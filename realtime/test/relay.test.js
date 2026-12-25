import test from "node:test";
import assert from "node:assert/strict";
import { WebSocketServer, WebSocket } from "ws";
import { createRelay } from "../src/relay.js";

// A fake Gemini Live server that speaks the documented protocol shape. It proves OUR side (setup, framing,
// audio relaying, interruption, errors); it cannot prove what the real service does.
function fakeGemini({ autoGreet = true } = {}) {
  const wss = new WebSocketServer({ port: 0 });
  const seen = [];
  wss.on("connection", (ws) => {
    ws.on("message", (raw) => {
      const m = JSON.parse(raw.toString());
      seen.push(m);
      if (m.setup) ws.send(JSON.stringify({ setupComplete: {} }));
      const rt = m.realtimeInput;
      if (rt?.text && autoGreet) {
        const pcm = Buffer.alloc(4800); // 100 ms at 24 kHz
        ws.send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: "audio/pcm;rate=24000", data: pcm.toString("base64") } }] } } }));
        ws.send(JSON.stringify({ serverContent: { outputTranscription: { text: "Hello there" } } }));
        ws.send(JSON.stringify({ serverContent: { turnComplete: true } }));
      }
    });
  });
  return { wss, seen, url: () => `ws://127.0.0.1:${wss.address().port}` };
}

async function setup(opts = {}) {
  const g = fakeGemini(opts.gemini);
  const relay = createRelay({ apiKey: opts.apiKey ?? "TEST-KEY", geminiUrl: g.url(), model: "test-model" });
  await new Promise((r) => relay.server.listen(0, "127.0.0.1", r));
  const port = relay.server.address().port;
  const connect = () => new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/api/live-call`);
    const got = { json: [], bin: [] };
    ws.on("message", (d, bin) => (bin ? got.bin.push(d) : got.json.push(JSON.parse(d.toString()))));
    ws.on("open", () => resolve({ ws, got }));
    ws.on("error", reject);
  });
  const stop = () => { relay.wss.close(); g.wss.close(); relay.server.close(); };
  return { g, relay, port, connect, stop };
}
const until = async (f, ms = 2000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error("timeout"); await new Promise((r) => setTimeout(r, 10)); } };

test("start -> setup sent with persona, voice, transcription; character greets first with audio", async () => {
  const s = await setup();
  const { ws, got } = await s.connect();
  ws.send(JSON.stringify({ type: "start", character: "arjun", language: "en", mode: "chat" }));
  await until(() => got.bin.length > 0);
  const setupMsg = s.g.seen.find((m) => m.setup).setup;
  assert.equal(setupMsg.model, "models/test-model");
  assert.equal(setupMsg.generationConfig.responseModalities[0], "AUDIO");
  assert.equal(setupMsg.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, "Puck");
  assert.match(setupMsg.systemInstruction.parts[0].text, /You are Arjun/);
  assert.match(setupMsg.systemInstruction.parts[0].text, /1 to 3 short sentences/);
  assert.ok(setupMsg.inputAudioTranscription && setupMsg.outputAudioTranscription);
  assert.ok(got.json.some((m) => m.type === "ready"));
  assert.ok(s.g.seen.some((m) => m.realtimeInput?.text?.includes("joined the call")), "greeting trigger sent");
  assert.equal(got.bin[0].length, 4800, "audio relayed as raw binary");
  await until(() => got.json.some((m) => m.type === "turn_complete"));
  assert.deepEqual(got.json.find((m) => m.type === "transcript"), { type: "transcript", role: "character", text: "Hello there" });
  ws.close(); s.stop();
});

test("mic audio is forwarded as base64 PCM 16 kHz; typed text goes in on the same socket; audio_end forwarded", async () => {
  const s = await setup({ gemini: { autoGreet: false } });
  const { ws, got } = await s.connect();
  ws.send(JSON.stringify({ type: "start", character: "mira" }));
  await until(() => got.json.some((m) => m.type === "ready"));
  ws.send(Buffer.alloc(640, 1));
  ws.send(JSON.stringify({ type: "user_text", text: "  what is a noun?  " }));
  ws.send(JSON.stringify({ type: "audio_end" }));
  await until(() => s.g.seen.some((m) => m.realtimeInput?.audioStreamEnd));
  const audio = s.g.seen.find((m) => m.realtimeInput?.audio).realtimeInput.audio;
  assert.equal(audio.mimeType, "audio/pcm;rate=16000");
  assert.equal(Buffer.from(audio.data, "base64").length, 640);
  assert.ok(s.g.seen.some((m) => m.realtimeInput?.text === "what is a noun?"));
  ws.close(); s.stop();
});

test("interrupt drops the rest of the old answer until the turn ends; a new typed message resumes", async () => {
  const s = await setup({ gemini: { autoGreet: false } });
  const { ws, got } = await s.connect();
  ws.send(JSON.stringify({ type: "start", character: "mira" }));
  await until(() => got.json.some((m) => m.type === "ready"));
  const [up] = [...s.g.wss.clients];
  const chunk = () => up.send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { data: Buffer.alloc(100).toString("base64") } }] } } }));
  chunk(); await until(() => got.bin.length === 1);
  ws.send(JSON.stringify({ type: "interrupt" }));
  await new Promise((r) => setTimeout(r, 50));
  chunk(); chunk();
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(got.bin.length, 1, "audio after interrupt is dropped");
  up.send(JSON.stringify({ serverContent: { turnComplete: true } }));
  await until(() => got.json.some((m) => m.type === "turn_complete"));
  chunk(); await until(() => got.bin.length === 2);
  ws.close(); s.stop();
});

test("Gemini's own interruption is passed on", async () => {
  const s = await setup({ gemini: { autoGreet: false } });
  const { ws, got } = await s.connect();
  ws.send(JSON.stringify({ type: "start" }));
  await until(() => got.json.some((m) => m.type === "ready"));
  [...s.g.wss.clients][0].send(JSON.stringify({ serverContent: { interrupted: true } }));
  await until(() => got.json.some((m) => m.type === "interrupted"));
  ws.close(); s.stop();
});

test("reconnect history goes into the system instruction", async () => {
  const s = await setup({ gemini: { autoGreet: false } });
  const { ws, got } = await s.connect();
  ws.send(JSON.stringify({ type: "start", character: "zed", history: [{ role: "student", text: "hi" }, { role: "character", text: "hello friend" }] }));
  await until(() => got.json.some((m) => m.type === "ready"));
  const text = s.g.seen.find((m) => m.setup).setup.systemInstruction.parts[0].text;
  assert.match(text, /Student: hi/);
  assert.match(text, /Zed the robot: hello friend/);
  assert.ok(s.g.seen.some((m) => m.realtimeInput?.text?.includes("back")));
  ws.close(); s.stop();
});

test("health reports availability; no key refuses the socket; foreign origins are refused", async () => {
  const s = await setup({ apiKey: "" });
  const h = await (await fetch(`http://127.0.0.1:${s.port}/api/live-call/health`)).json();
  assert.equal(h.available, false);
  await assert.rejects(s.connect());
  s.stop();
  const t = await setup();
  const h2 = await (await fetch(`http://127.0.0.1:${t.port}/api/live-call/health`)).json();
  assert.equal(h2.available, true);
  assert.ok(!JSON.stringify(h2).includes("TEST-KEY"), "the key is never exposed");
  await assert.rejects(new Promise((res, rej) => { const w = new WebSocket(`ws://127.0.0.1:${t.port}/api/live-call`, { headers: { origin: "https://evil.example" } }); w.on("open", res); w.on("error", rej); }));
  t.stop();
});

test("a dead Gemini connection becomes a readable error, not silence", async () => {
  const relay = createRelay({ apiKey: "K", geminiUrl: "ws://127.0.0.1:1", model: "m" });
  await new Promise((r) => relay.server.listen(0, "127.0.0.1", r));
  const ws = new WebSocket(`ws://127.0.0.1:${relay.server.address().port}/api/live-call`);
  const got = [];
  ws.on("message", (d) => got.push(JSON.parse(d.toString())));
  await new Promise((r) => ws.on("open", r));
  ws.send(JSON.stringify({ type: "start" }));
  await until(() => got.some((m) => m.type === "error"));
  assert.match(got.find((m) => m.type === "error").message, /refused every model/);
  relay.wss.close(); relay.server.close();
});

test("a model Google rejects is skipped: next model (and a minimal setup) is tried, the student never notices", async () => {
  const seen = [];
  const wss = new WebSocketServer({ port: 0 });
  wss.on("connection", (ws) => {
    ws.on("message", (raw) => {
      const m = JSON.parse(raw.toString());
      seen.push(m);
      if (m.setup) {
        if (m.setup.model === "models/bad-model") return ws.close(1008, "model not found");
        if (m.setup.model === "models/picky" && m.setup.realtimeInputConfig) return ws.close(1007, "unknown field");
        ws.send(JSON.stringify({ setupComplete: {} }));
      }
    });
  });
  const relay = createRelay({ apiKey: "K", geminiUrl: `ws://127.0.0.1:${wss.address().port}`, model: "bad-model, picky ,good" });
  await new Promise((r) => relay.server.listen(0, "127.0.0.1", r));
  const ws = new WebSocket(`ws://127.0.0.1:${relay.server.address().port}/api/live-call`);
  const got = [];
  ws.on("message", (d, bin) => { if (!bin) got.push(JSON.parse(d.toString())); });
  await new Promise((r) => ws.on("open", r));
  ws.send(JSON.stringify({ type: "start" }));
  await until(() => got.some((m) => m.type === "ready"));
  assert.equal(got.find((m) => m.type === "ready").model, "picky", "picky works once the optional VAD fields are left out");
  assert.ok(!got.some((m) => m.type === "error"));
  const setups = seen.filter((m) => m.setup).map((m) => m.setup.model + (m.setup.realtimeInputConfig ? "+vad" : ""));
  assert.deepEqual(setups, ["models/bad-model+vad", "models/bad-model", "models/picky+vad", "models/picky"]);
  ws.close(); relay.wss.close(); wss.close(); relay.server.close();
});

test("reports how long the first caption and first voice took after the student stopped", async () => {
  const s = await setup({ gemini: { autoGreet: false } });
  const { ws, got } = await s.connect();
  ws.send(JSON.stringify({ type: "start" }));
  await until(() => got.json.some((m) => m.type === "ready"));
  ws.send(JSON.stringify({ type: "user_text", text: "hi" }));
  await new Promise((r) => setTimeout(r, 120));
  const [up] = [...s.g.wss.clients];
  up.send(JSON.stringify({ serverContent: { outputTranscription: { text: "Hey" } } }));
  up.send(JSON.stringify({ serverContent: { modelTurn: { parts: [{ inlineData: { data: Buffer.alloc(10).toString("base64") } }] } } }));
  await until(() => got.json.filter((m) => m.type === "timing").length >= 2);
  const t = got.json.filter((m) => m.type === "timing").at(-1);
  assert.ok(t.audioMs >= 100 && t.audioMs < 1500, `audioMs ${t.audioMs}`);
  assert.ok(t.captionMs >= 100);
  ws.close(); s.stop();
});
