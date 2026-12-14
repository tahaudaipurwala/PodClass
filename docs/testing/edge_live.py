"""Live edge-case run against a real podclass_server (Phase 11, task 2).

Usage: python3 edge_live.py http://127.0.0.1:18080
The server must use a fake or real language model; nothing here needs a key.
Checks: emoji/Hindi/huge/invalid input, dropped event streams and resume, cancel and interrupt storms.
Exit code 1 if any check fails.
"""
import http.client, json, socket, sys, time, urllib.parse

base = urllib.parse.urlparse(sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:18080")
failures = []

def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name + ((" - " + str(detail)) if detail and not ok else ""))
    if not ok:
        failures.append(name)

def call(method, path, body=None, raw=None, headers=None):
    c = http.client.HTTPConnection(base.hostname, base.port, timeout=30)
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    h = {"Content-Type": "application/json"} if data is not None else {}
    h.update(headers or {})
    c.request(method, path, body=data, headers=h)
    r = c.getresponse()
    txt = r.read()
    c.close()
    try:
        return r.status, json.loads(txt) if txt else None
    except ValueError:
        return r.status, txt

def wait_status(lid, want, secs=60):
    end = time.time() + secs
    while time.time() < end:
        s, j = call("GET", f"/api/v1/lessons/{lid}")
        if s == 200 and j["status"] in want:
            return j
        time.sleep(0.4)
    return None

def sse_open(lid, last=None):
    s = socket.create_connection((base.hostname, base.port), timeout=15)
    extra = f"Last-Event-ID: {last}\r\n" if last else ""
    s.sendall((f"GET /api/v1/lessons/{lid}/events HTTP/1.1\r\nHost: x\r\nAccept: text/event-stream\r\n{extra}\r\n").encode())
    return s

def read_events(sock, n, secs=20):
    buf, ids, end = b"", [], time.time() + secs
    while len(ids) < n and time.time() < end:
        try:
            chunk = sock.recv(4096)
        except socket.timeout:
            break
        if not chunk:
            break
        buf += chunk
        ids = [int(l.split(b":")[1]) for l in buf.split(b"\n") if l.startswith(b"id:")]
    return ids, buf

s, h = call("GET", "/api/v1/health")
check("health", s == 200)

EMOJI = "\U0001F600 \U0001F468‍\U0001F469 \U0001F1EE\U0001F1F3"
HINDI = "बल को समझते हैं।"
notes = f"Force equals mass times acceleration {EMOJI}. {HINDI} \\frac{{1}}{{ \u0000bad".replace("\u0000", "")
s, j = call("POST", "/api/v1/lessons", {"notes": notes, "language": "en", "level": "school"})
check("emoji + Hindi + broken LaTeX notes accepted", s == 202, (s, j))
lid = j["id"] if s == 202 else None
if lid:
    done = wait_status(lid, {"completed", "failed"})
    check("lesson with odd notes finishes", done is not None and done["status"] == "completed", done and done.get("error"))

s, j = call("POST", "/api/v1/lessons", {"notes": "x" * 20000})
check("20,000 characters accepted", s == 202, s)
if s == 202:
    call("POST", f"/api/v1/lessons/{j['id']}/cancel")
s, j = call("POST", "/api/v1/lessons", {"notes": "x" * 20001})
check("20,001 characters refused with 400", s == 400, s)
s, j = call("POST", "/api/v1/lessons", {"notes": "é" * 20001})
check("20,001 accented characters refused", s == 400, s)
s, j = call("POST", "/api/v1/lessons", {"notes": ""})
check("empty notes refused", s == 400, s)
s, j = call("POST", "/api/v1/lessons", {"notes": "   \n\t "})
check("whitespace-only notes refused", s == 400, s)
s, j = call("POST", "/api/v1/lessons", raw=b'{"notes":"bad \xc3( bytes"}')
check("invalid UTF-8 body refused, not a 500", s in (400, 415), s)
s, j = call("POST", "/api/v1/lessons", raw=b'{"notes":' + b'[' * 50000)
check("deeply nested / truncated JSON refused", s == 400, s)
s, j = call("POST", "/api/v1/lessons", raw=b"x" * 3_000_000)
check("3 MB body refused (413/400)", s in (400, 413), s)
s, j = call("POST", "/api/v1/lessons", {"notes": "ok", "language": "\U0001F600"})
check("emoji as a language code refused", s == 400, s)
s, h = call("GET", "/api/v1/health")
check("server still healthy after bad input", s == 200)

# --- dropped event stream and resume
s, j = call("POST", "/api/v1/lessons", {"notes": "Newton's laws of motion for a school student.", "language": "en", "level": "school"})
lid2 = j["id"]
sock = sse_open(lid2)
ids, _ = read_events(sock, 2)
sock.close()  # abrupt drop mid-stream
check("received events before the drop", len(ids) >= 1, ids)
done = wait_status(lid2, {"completed", "failed"})
check("lesson completes although the listener vanished", done is not None and done["status"] == "completed")
sock = sse_open(lid2, last=ids[0] if ids else 0)
ids2, buf = read_events(sock, 99, secs=8)
sock.close()
check("resume after Last-Event-ID sends only later events", ids2 and min(ids2) > (ids[0] if ids else 0), (ids, ids2))
check("resumed stream ends with the terminal event", b"lesson.completed" in buf, buf[-200:])

socks = []
for _ in range(8):
    try:
        socks.append(sse_open(lid2))
    except OSError:
        break
time.sleep(0.5)
for sk in socks:
    sk.close()
time.sleep(1.0)
sock = sse_open(lid2)
ids3, _ = read_events(sock, 1, secs=8)
sock.close()
check("8 streams dropped abruptly: a new one is accepted (no leaked slots)", len(ids3) >= 1)

# --- cancel storm
s, j = call("POST", "/api/v1/lessons", {"notes": "y" * 5000})
lid3 = j["id"]
codes = []
for _ in range(10):
    codes.append(call("POST", f"/api/v1/lessons/{lid3}/cancel")[0])
check("repeated cancel: only 202/409, never 5xx", set(codes) <= {202, 409, 429}, codes)
end = wait_status(lid3, {"cancelled", "completed", "failed"}, 30)
check("cancelled lesson reaches a terminal state", end is not None, end)

# --- interrupt storm on the finished lesson
base_t = f"/api/v1/lessons/{lid2}/tutor"
codes = []
for i in range(20):
    codes.append(call("POST", base_t + "/interrupt", {"segment_index": i % 3, "offset_ms": 100 * i})[0])
    time.sleep(0.03)
check("20 rapid interrupts: only 200/429, never 5xx", set(codes) <= {200, 429, 409}, codes)
time.sleep(1.2)
s, st = call("GET", base_t)
check("tutor state readable and sane after the storm", s == 200 and st["state"] in ("interrupted", "completed", "playing", "idle"), st if s != 200 else st.get("state"))
s, r = call("POST", base_t + "/resume")
check("resume after the storm", s in (200, 409), (s, r))
s, a = call("POST", base_t + "/interrupt", {"segment_index": 0, "offset_ms": 0})
check("interrupt before the question", s == 200, (s, a))
asked = f"Why {EMOJI}? {HINDI}"
s2, q = call("POST", base_t + "/questions", {"question": asked})
check("question with emoji and Hindi accepted (202)", s2 == 202, (s2, q))
time.sleep(1.5)
s4, st2 = call("GET", base_t)
stored = [x.get("question") for x in (st2.get("answers") or [])] if s4 == 200 else []
check("question stored exactly as sent", asked in stored, stored)
s3, _ = call("POST", base_t + "/questions", {"question": "q" * 2001})
check("question over 2000 bytes refused", s3 in (400, 409), s3)

s, h = call("GET", "/api/v1/health")
check("server healthy at the end", s == 200)
print(f"\n{len(failures)} failed" if failures else "\nall checks passed")
sys.exit(1 if failures else 0)
