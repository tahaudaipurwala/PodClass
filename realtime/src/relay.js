import http from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { CHARACTERS, greetingPrompt, systemInstruction } from "./personas.js";

// Tried in order until one accepts the session. Google retires and renames Live models, so this is a list, and a setting.
export const DEFAULT_MODELS = ["gemini-3.8-live", "gemini-3.1-flash-live-preview", "gemini-2.5-flash-native-audio-preview-12-2025"];
export const DEFAULT_MODEL = DEFAULT_MODELS.join(",");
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
  const models = String(model).split(",").map((m) => m.trim()).filter(Boolean);
  let sessions = 0;
  const server = http.createServer((req, res) => {
    if (req.url?.startsWith("/api/live-call/health")) {
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify({ available: Boolean(apiKey), model: models[0], models, sessions }));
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

    // Each attempt = (model, full or minimal setup). A model that does not exist, is not on this key's plan, or rejects a field
    // closes the socket before setupComplete; then the next attempt runs. The student only sees an error if all fail.
    let attempts = [];
    let attemptNo = 0;
    let lastReason = "";
    let inputAt = 0; // when the student last finished saying/typing something (for timing)
    let firstOut = { caption: 0, audio: 0 };

    function open(start) {
      attempts = models.flatMap((m) => [{ model: m, minimal: false }, { model: m, minimal: true }]);
      tryNext(start);
    }

    function tryNext(start) {
      if (closed) return;
      const at = attempts[attemptNo++];
      if (!at) return fail(`The voice service refused every model I tried (${models.join(", ")}). ${lastReason}`.trim());
      const c = CHARACTERS[start.character] ?? CHARACTERS.mira;
      let settled = false;
      const ws = new WebSocket(`${geminiUrl}?key=${encodeURIComponent(apiKey)}`);
      upstream = ws;
      const next = (why) => {
        if (settled || ready) return;
        settled = true;
        clearTimeout(timer);
        lastReason = why;
        log(`attempt ${attemptNo} (${at.model}${at.minimal ? ", minimal" : ""}) failed: ${why}`);
        try { ws.close(); } catch { /* closed */ }
        tryNext(start);
      };
      const timer = setTimeout(() => next("no answer in time"), SETUP_TIMEOUT_MS);
      ws.on("open", () => {
        const setup = {
          model: `models/${at.model}`,
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: c.voice } } },
          },
          systemInstruction: { parts: [{ text: systemInstruction(start) }] },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        };
        if (!at.minimal) {
          setup.realtimeInputConfig = {
            automaticActivityDetection: {
              disabled: false,
              startOfSpeechSensitivity: "START_SENSITIVITY_HIGH",
              endOfSpeechSensitivity: "END_SENSITIVITY_HIGH", // answer soon after the student stops
              prefixPaddingMs: 80,
              silenceDurationMs: 400,
            },
            activityHandling: "START_OF_ACTIVITY_INTERRUPTS",
          };
        }
        ws.send(JSON.stringify({ setup }));
      });
      ws.on("message", (raw) => {
        let m;
        try { m = JSON.parse(raw.toString()); } catch { return; }
        if (upstream !== ws) return;
        if (m.setupComplete) {
          clearTimeout(timer);
          settled = true;
          ready = true;
          log(`session open on ${at.model}${at.minimal ? " (minimal setup)" : ""}`);
          sendJson({ type: "ready", model: at.model });
          inputAt = Date.now();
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
          if (d && !turnOpen) { turnOpen = true; firstOut = { caption: firstOut.caption, audio: 0 }; }
          if (d && !firstOut.audio) { firstOut.audio = Date.now() - inputAt; reportTiming(); }
          if (d && !dropping && client.readyState === WebSocket.OPEN) client.send(Buffer.from(d, "base64"), { binary: true });
        }
        if (s.inputTranscription?.text) { inputAt = Date.now(); firstOut = { caption: 0, audio: 0 }; sendJson({ type: "transcript", role: "student", text: s.inputTranscription.text }); }
        if (s.outputTranscription?.text) {
          if (!firstOut.caption) { firstOut.caption = Date.now() - inputAt; reportTiming(); }
          if (!dropping) sendJson({ type: "transcript", role: "character", text: s.outputTranscription.text });
        }
        if (s.turnComplete) { dropping = false; turnOpen = false; sendJson({ type: "turn_complete" }); }
      });
      ws.on("error", (e) => { if (!ready) next(e.message); else { log("upstream error", e.message); fail("The connection to the voice service (Gemini Live) dropped."); } });
      ws.on("unexpected-response", (_req, res) => {
        const why = res.statusCode === 401 || res.statusCode === 403 ? `Gemini refused the key (HTTP ${res.statusCode}).` : `Gemini answered HTTP ${res.statusCode}.`;
        if (res.statusCode === 401 || res.statusCode === 403) { settled = true; clearTimeout(timer); fail(why); } else next(why);
      });
      ws.on("close", (code, reason) => {
        const why = `closed (code ${code})${reason?.length ? `: ${reason.toString().slice(0, 160)}` : ""}`;
        if (!ready) return next(why);
        clearTimeout(timer);
        if (!closed && upstream === ws) fail(`The voice service ended the call: ${why}.`);
      });
    }

    function reportTiming() {
      if (!inputAt) return;
      sendJson({ type: "timing", captionMs: firstOut.caption || null, audioMs: firstOut.audio || null });
      log(`reply timing: caption ${firstOut.caption || "-"} ms, voice ${firstOut.audio || "-"} ms after the student stopped`);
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
        if (text) { inputAt = Date.now(); firstOut = { caption: 0, audio: 0 }; up({ realtimeInput: { text } }); }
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
