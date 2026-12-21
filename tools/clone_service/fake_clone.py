"""A stand-in for server.py used by PodClass's own tests: no model, answers with a tone whose pitch depends on the
reference recording, so a test can tell which person's reference was used."""
import base64, hashlib, io, json, math, struct, sys, wave
from http.server import BaseHTTPRequestHandler, HTTPServer

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def _send(self, status, body, ct="application/json"):
        self.send_response(status); self.send_header("Content-Type", ct); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        if self.path == "/health": self._send(200, json.dumps({"ok": True, "languages": ["en", "hi", "de"], "device": "fake"}).encode())
        else: self._send(404, b"{}")
    def do_POST(self):
        req = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        ref = base64.b64decode(req["reference_audio"])
        hz = 300 + hashlib.sha256(ref).digest()[0]
        n = 22050
        pcm = b"".join(struct.pack("<h", int(8000 * math.sin(2 * math.pi * hz * i / n))) for i in range(n))
        out = io.BytesIO()
        with wave.open(out, "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(n); w.writeframes(pcm)
        self._send(200, out.getvalue(), "audio/wav")
HTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
