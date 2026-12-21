"""PodClass own-voice add-on: speaks text in a voice copied from ONE consented recording, using Chatterbox
(Resemble AI, MIT licence). PodClass only ever sends it the reference recording of an own voice whose owner recorded
it and read the consent sentence (see docs/OWN_VOICE.md).

    pip install chatterbox-tts
    python server.py --port 8200            # add --device cpu if there is no NVIDIA GPU (slow)

It listens on 127.0.0.1 only. Then put PODCLASS_CLONE_URL=http://127.0.0.1:8200 in backend/.env.

NOT verified by the PodClass authors: they could not run Chatterbox where this was written. The calls follow the
model card (ChatterboxMultilingualTTS.from_pretrained / generate(language_id=...)); `audio_prompt_path` for the
multilingual model is assumed to work as it does for the English model. If it does not, /health still answers and
/speak reports the real error text.
"""
import argparse
import base64
import io
import json
import os
import re
import tempfile
import threading
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

# Languages in Chatterbox's model card that PodClass also has.
LANGUAGES = ["ar", "da", "de", "el", "en", "es", "fi", "fr", "hi", "it", "ja", "ko", "nl", "no", "pl", "pt", "ru", "sv", "sw", "tr", "zh"]
MAX_BODY = 8 * 1024 * 1024
LOCK = threading.Lock()  # one model, one request at a time
MODEL = {}


def load_model(device):
    import torch
    from chatterbox.mtl_tts import ChatterboxMultilingualTTS

    if device == "auto":
        device = "cuda" if torch.cuda.is_available() else "cpu"
    MODEL["tts"] = ChatterboxMultilingualTTS.from_pretrained(device=device)
    MODEL["device"] = device


def chunks(text, limit=240):
    sentences = re.split(r"(?<=[.!?。！？।؟])\s+", text.strip())
    out, cur = [], ""
    for s in sentences:
        if cur and len(cur) + len(s) + 1 > limit:
            out.append(cur)
            cur = s
        else:
            cur = (cur + " " + s).strip()
    if cur:
        out.append(cur)
    return out or [text]


def speak(text, language, ref_wav_bytes):
    import numpy as np

    tts = MODEL["tts"]
    # A temporary FOLDER, not NamedTemporaryFile: on Windows an open temporary file cannot be opened by name again.
    with tempfile.TemporaryDirectory() as folder:
        ref_path = os.path.join(folder, "reference.wav")
        with open(ref_path, "wb") as f:
            f.write(ref_wav_bytes)
        pieces = []
        for part in chunks(text):
            wav = tts.generate(part, language_id=language, audio_prompt_path=ref_path)
            pieces.append(wav.squeeze().detach().cpu().numpy())
            pieces.append(np.zeros(int(tts.sr * 0.15), dtype="float32"))
    audio = np.concatenate(pieces)
    pcm = (np.clip(audio, -1.0, 1.0) * 32767).astype("<i2").tobytes()
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(int(tts.sr))
        w.writeframes(pcm)
    return out.getvalue()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):  # never log request bodies
        pass

    def _send(self, status, body, content_type="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _json(self, status, obj):
        self._send(status, json.dumps(obj).encode())

    def do_GET(self):
        if self.path == "/health":
            self._json(200, {"ok": "tts" in MODEL, "languages": LANGUAGES, "device": MODEL.get("device", "")})
        else:
            self._json(404, {"error": "not found"})

    def do_POST(self):
        if self.path != "/speak":
            return self._json(404, {"error": "not found"})
        n = int(self.headers.get("Content-Length", 0))
        if n <= 0 or n > MAX_BODY:
            return self._json(413, {"error": "body too large"})
        try:
            req = json.loads(self.rfile.read(n))
            text, language = str(req["text"]).strip(), str(req["language"])
            ref = base64.b64decode(req["reference_audio"])
        except Exception:
            return self._json(400, {"error": "bad request"})
        if not text or len(text) > 4000 or language not in LANGUAGES:
            return self._json(400, {"error": "text empty, too long, or language not supported"})
        try:
            with LOCK:
                wav = speak(text, language, ref)
        except Exception as e:  # report the real reason to PodClass
            return self._json(500, {"error": f"{type(e).__name__}: {e}"[:300]})
        self._send(200, wav, "audio/wav")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8200)
    ap.add_argument("--device", default="auto", help="auto, cuda or cpu")
    args = ap.parse_args()
    print("Loading Chatterbox (first run downloads the model)...")
    load_model(args.device)
    print(f"Ready on 127.0.0.1:{args.port} ({MODEL['device']})")
    ThreadingHTTPServer(("127.0.0.1", args.port), Handler).serve_forever()
