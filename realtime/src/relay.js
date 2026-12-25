import http from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { CHARACTERS, greetingPrompt, systemInstruction } from "./personas.js";

export const DEFAULT_MODEL = "gemini-2.5-flash-native-audio-preview-12-2025";
export const GEMINI_URL = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent";
const MAX_SESSIONS = 20;
const SETUP_TIMEOUT_MS = 12_000;
const MAX_TEXT = 600;
const MAX_AUDIO_FRAME = 64 * 1024;

/**
 * Streaming call relay. One browser socket <-> one Gemini Live socket.
 *
 * Browser -> relay:  JSON {type:"start"|"user_text"|"audio_end"|"interrupt"|"end"}, binary = PCM16 mono 16 kHz.
 * Relay -> browser:  JSON {type:"ready"|"transcript"|"interrupted"|"turn_complete"|"go_away"|"error"}, binary = PCM16 mono 24 kHz.
 *
 * The API key is read here, on the server, and goes only to Google. The browser never sees it.
 */
export function createRelay({ apiKey, model = DEFAULT_MODEL, geminiUrl = GEMINI_URL, log = () => undefined } = {}) {
  let sessions = 0;
  const server = http.createServer((req, res) => {
    if (req.url?.startsWith("/api/live-call/health")) {
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify({ available: Boolean(apiKey), model, sessions }));
      return;
    }
    res.writeHead(404).end();
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_AUDIO_FRAME });

  server.on("upgrade", (req, socket, head) => {
    const okPath = req.url?.split("?")[0] === "/api/live-call";
    const origin = req.headers.origin;
    // Browsers always send Origin on WebSocket handshakes: refuse pages from other sites.
    let sameSite = true;
    if (origin) {
      try { sameSite = new URL(origin).host === req.headers.host; } catch { sameSite = false; }
    }
    if (!okPath || !sameSite || !apiKey || sessions >= MAX_SESSIONS) {
      socket.write(`HTTP/1.1 ${!okPath ? 404 : !sameSite ? 403 : !apiKey ? 503 : 429} Refused\r\n\r\n`);
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => handle(ws));
  });

  function handle(client) {
    sessions++;
    let upstream = null;
    let ready = false;
    let dropping = false; // after "interrupt": drop the rest of the old answer until Gemini ends it
    let turnOpen = false; // an answer is being generated/forwarded right now (so an "interrupt" has something to cut)
    let closed = false;
    const pending = []; // client messages that arrived before the session was ready
    const sendJson = (o) => { if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(o)); };
    const up = (o) => { if (upstream?.readyState === WebSocket.OPEN) upstream.send(JSON.stringify(o)); };
    const fail = (message) => { sendJson({ type: "error", message }); close(); };
    function close() {
      if (closed) return;
      closed = true;
      sessions--;
      try { upstream?.close(); } catch { /* already closed */ }
      try { client.close(); } catch { /* already closed */ }
    }

    const alive = setInterval(() => { if (client.readyState === WebSocket.OPEN) client.ping(); }, 20_000);
    client.on("close", () => { clearInterval(alive); close(); });
    client.on("error", () => close());

    function open(start) {
      const c = CHARACTERS[start.character] ?? CHARACTERS.mira;
      upstream = new WebSocket(`${geminiUrl}?key=${encodeURIComponent(apiKey)}`);
      const timer = setTimeout(() => fail("The voice service did not answer in time. Check your internet connection and the Gemini key."), SETUP_TIMEOUT_MS);
      upstream.on("open", () => {
        up({
          setup: {
            model: `models/${model}`,
            generationConfig: {
              responseModalities: ["AUDIO"],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: c.voice } } },
            },
            systemInstruction: { parts: [{ text: systemInstruction(start) }] },
            realtimeInputConfig: {
              automaticActivityDetection: {
                disabled: false,
                startOfSpeechSensitivity: "START_SENSITIVITY_HIGH",
                endOfSpeechSensitivity: "END_SENSITIVITY_HIGH", // answer soon after the student stops
                prefixPaddingMs: 80,
                silenceDurationMs: 450,
              },
              activityHandling: "START_OF_ACTIVITY_INTERRUPTS",
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
        });
      });
      upstream.on("message", (raw) => {
        let m;
        try { m = JSON.parse(raw.toString()); } catch { return; }
        if (m.setupComplete) {
          clearTimeout(timer);
          ready = true;
          sendJson({ type: "ready", model });
          up({ realtimeInput: { text: greetingPrompt(start) } }); // the character speaks first
          for (const p of pending.splice(0)) onClient(p.data, p.isBinary);
          return;
        }
        if (m.goAway) { sendJson({ type: "go_away" }); return; }
        const s = m.serverContent;
        if (!s) return;
        if (s.interrupted) { dropping = false; turnOpen = false; sendJson({ type: "interrupted" }); }
        const parts = s.modelTurn?.parts ?? [];
        for (const p of parts) {
          const d = p.inlineData?.data;
          if (d) turnOpen = true;
          if (d && !dropping && client.readyState === WebSocket.OPEN) client.send(Buffer.from(d, "base64"), { binary: true });
        }
        if (s.inputTranscription?.text) sendJson({ type: "transcript", role: "student", text: s.inputTranscription.text });
        if (s.outputTranscription?.text && !dropping) sendJson({ type: "transcript", role: "character", text: s.outputTranscription.text });
        if (s.turnComplete) { dropping = false; turnOpen = false; sendJson({ type: "turn_complete" }); }
      });
      upstream.on("error", (e) => { clearTimeout(timer); log("upstream error", e.message); fail("Could not reach the voice service (Gemini Live). " + (ready ? "The call dropped." : "Check the key and your internet connection.")); });
      upstream.on("unexpected-response", (_req, res) => { clearTimeout(timer); fail(res.statusCode === 401 || res.statusCode === 403 ? "Gemini refused the key (HTTP " + res.statusCode + ")." : "Gemini answered HTTP " + res.statusCode + "."); });
      upstream.on("close", (code, reason) => {
        clearTimeout(timer);
        if (!closed) fail(`The voice service ended the call${reason?.length ? `: ${reason.toString().slice(0, 160)}` : ""} (code ${code}).`);
      });
    }

    function onClient(data, isBinary) {
      if (isBinary) {
        if (!ready) return; // audio before the session is open is just dropped
        up({ realtimeInput: { audio: { mimeType: "audio/pcm;rate=16000", data: Buffer.from(data).toString("base64") } } });
        return;
      }
      let m;
      try { m = JSON.parse(data.toString()); } catch { return; }
      if (m.type === "start") {
        if (upstream) return;
        if (typeof m.character !== "string" || !(m.character in CHARACTERS)) m.character = "mira";
        open(m);
      } else if (!ready) {
        pending.push({ data, isBinary });
      } else if (m.type === "user_text") {
        const text = String(m.text ?? "").trim().slice(0, MAX_TEXT);
        if (text) up({ realtimeInput: { text } });
      } else if (m.type === "audio_end") {
        up({ realtimeInput: { audioStreamEnd: true } });
      } else if (m.type === "interrupt") {
        if (turnOpen) dropping = true; // stop forwarding what is left of the old answer (only if there is one: a stale flag would eat the next answer)
      } else if (m.type === "end") {
        close();
      }
    }
    client.on("message", (data, isBinary) => onClient(data, isBinary));
  }

  return { server, wss, sessions: () => sessions };
}
