import { WebSocketServer } from "ws";

/**
 * A stand-in for the Gemini Live WebSocket, speaking the documented message shapes. It answers the greeting trigger and
 * typed text with a sine tone (24 kHz PCM16, 100 ms chunks, sent in real time) plus a caption, so the whole path
 * (relay, browser socket, audio queue, captions) can run with no network. It proves OUR code, not Google's service.
 */
export function fakeGemini({ port = 0, toneMs = 1200, respond = true } = {}) {
  const wss = new WebSocketServer({ port });
  const seen = [];
  const stats = { micFrames: 0 };
  wss.on("connection", (ws) => {
    let speaking = null;
    const stop = () => { if (speaking) { clearInterval(speaking.t); speaking = null; } };
    const say = (caption, ms = toneMs) => {
      stop();
      let sent = 0;
      const chunks = Math.ceil(ms / 100);
      ws.send(JSON.stringify({ serverContent: { outputTranscription: { text: caption } } }));
      const t = setInterval(() => {
        const pcm = Buffer.alloc(4800);
        for (let i = 0; i < 2400; i++) pcm.writeInt16LE(Math.round(Math.sin(((sent * 2400 + i) / 24000) * 2 * Math.PI * 330) * 9000), i * 2);
        ws.send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: "audio/pcm;rate=24000", data: pcm.toString("base64") } }] } } }));
        if (++sent >= chunks) { stop(); ws.send(JSON.stringify({ serverContent: { turnComplete: true } })); }
      }, 100);
      speaking = { t };
    };
    ws.on("message", (raw) => {
      const m = JSON.parse(raw.toString());
      seen.push(m);
      if (m.setup) ws.send(JSON.stringify({ setupComplete: {} }));
      const rt = m.realtimeInput;
      if (rt?.audio) stats.micFrames++;
      if (rt?.text && respond) {
        if (speaking) { stop(); ws.send(JSON.stringify({ serverContent: { interrupted: true } })); }
        if (rt.text.includes("joined the call")) say("Hello, I am your friendly robot. What shall we learn today?", toneMs);
        else say(`You said: ${rt.text}`, toneMs);
      }
    });
    ws.on("close", stop);
  });
  return { wss, seen, stats, port: () => wss.address().port, url: () => `ws://127.0.0.1:${wss.address().port}` };
}
