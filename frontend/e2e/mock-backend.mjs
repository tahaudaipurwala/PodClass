// A tiny stand-in for the C++ backend, implementing API_SPECIFICATION.md for browser tests:
// create a lesson, stream its events (SSE) with delays, serve WAV audio with Range support.
// It exists so CI can test the web app in a real browser without building the C++ server.
// The same end-to-end test also runs against the REAL backend (see e2e/README.md), which is what
// keeps this file honest.
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";

const PORT = Number(process.env.MOCK_BACKEND_PORT ?? 18181);
const STEP_MS = Number(process.env.MOCK_STEP_MS ?? 250); // time between parts

/** A mono 16-bit 8 kHz sine tone of `seconds` length: a valid WAV the browser can decode. */
function wav(seconds, hertz) {
  const rate = 8000;
  const samples = Math.round(seconds * rate);
  const data = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hertz * i) / rate) * 8000), i * 2);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

const PARTS = [
  { kind: "introduction", display: "Ohm's law", spoken: "Let's see how voltage, current and resistance connect.", seconds: 2.0, hz: 440 },
  { kind: "equation_walkthrough", display: "$$V = I R$$", spoken: "Voltage equals current times resistance.", seconds: 2.0, hz: 550 },
  { kind: "recap", display: "Recap: voltage is current times resistance.", spoken: "To recap, voltage is current times resistance.", seconds: 2.0, hz: 660 },
];
const audio = new Map(); // hash -> Buffer
const segments = PARTS.map((p, index) => {
  const bytes = wav(p.seconds, p.hz);
  const hash = createHash("sha256").update(bytes).digest("hex");
  audio.set(hash, bytes);
  return {
    index,
    kind: p.kind,
    display_text: p.display,
    spoken_text: p.spoken,
    audio_url: `/api/v1/audio/${hash}.wav`,
    duration_ms: Math.round(p.seconds * 1000),
  };
});

/** id -> { status, title, shown, language, level, created, timer } */
const lessons = new Map();

function advance(id) {
  const lesson = lessons.get(id);
  if (!lesson || lesson.status !== "generating") return;
  if (lesson.shown === 0 && lesson.title === "") lesson.title = "Ohm's law";
  else if (lesson.shown < segments.length) lesson.shown += 1;
  else {
    lesson.status = "completed";
    return;
  }
  lesson.timer = setTimeout(() => advance(id), STEP_MS);
}

function lessonJson(id) {
  const l = lessons.get(id);
  return {
    id,
    status: l.status,
    title: l.title,
    language: l.language,
    level: l.level,
    voice: l.voice,
    error: null,
    created_at: l.created,
    updated_at: l.created,
    segments: segments.slice(0, l.shown),
  };
}

/** The same events as the real server's replay_events(): ids 1.., title first, terminal last. */
function events(id) {
  const l = lessons.get(id);
  const out = [];
  if (l.title !== "") out.push(["lesson.title", { title: l.title }]);
  for (const s of segments.slice(0, l.shown)) out.push(["segment.ready", s]);
  if (l.status === "completed") out.push(["lesson.completed", { status: "completed", title: l.title, segment_count: segments.length }]);
  if (l.status === "cancelled") out.push(["lesson.cancelled", { status: "cancelled" }]);
  return out;
}

function send(res, status, body, headers = {}) {
  const text = body === undefined ? "" : JSON.stringify(body);
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers });
  res.end(text);
}
const error = (res, status, code, message) => send(res, status, { error: { code, message, retryable: false, request_id: "req_mock" } });


// ---- Tutor (API_SPECIFICATION.md, section 2b): a small copy of the real state machine ---------
const ANSWER_MS = Number(process.env.MOCK_ANSWER_MS ?? 900);
const images = new Map(); // id -> { bytes, type }
const ocrCalls = [];
const sttCalls = [];

const VOICES = [
  { id: "en-maya", name: "Maya", language: "en", description: "warm, clear", available: true },
  { id: "en-daniel", name: "Daniel", language: "en", description: "calm, steady", available: true },
  { id: "en-eli", name: "Eli", language: "en", description: "bright, friendly", available: true },
  { id: "hi-asha", name: "Asha", language: "hi", description: "calm, unhurried", available: true },
  { id: "hi-ravi", name: "Ravi", language: "hi", description: "steady", available: false },
];
const DEFAULT_VOICE = { en: "en-maya", hi: "hi-asha" };

const answerWav = wav(1.5, 330);
const answerHash = createHash("sha256").update(answerWav).digest("hex");
audio.set(answerHash, answerWav);
const tutors = new Map(); // lesson id -> { state, current, resume, answers, active, next, timer }

function tutorOf(id) {
  if (!tutors.has(id)) tutors.set(id, { state: "playing", current: 0, resume: null, answers: [], active: null, next: 1, timer: null });
  return tutors.get(id);
}
function tutorJson(id, extra = {}) {
  const l = lessons.get(id);
  const t = tutorOf(id);
  return {
    state: l.status === "completed" && t.state === "playing" && t.current >= segments.length ? "completed" : t.state,
    current_segment: t.current,
    segments_ready: l.shown,
    generation_finished: l.status === "completed",
    generation_failed: l.status === "failed",
    resume_point: t.resume,
    active_answer: t.active,
    answers: t.answers,
    ...extra,
  };
}
function readBody(req, res, then) {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    try {
      const body = raw === "" ? {} : JSON.parse(raw);
      if (body === null || typeof body !== "object" || Array.isArray(body)) throw new Error("not an object");
      then(body);
    } catch {
      error(res, 400, "invalid_argument", "the request body is not a JSON object");
    }
  });
}
const whole = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;

function tutorRoute(req, res, id, action) {
  const l = lessons.get(id);
  if (!l) return error(res, 404, "not_found", "no such lesson");
  const t = tutorOf(id);
  if (req.method === "GET" && action === "") return send(res, 200, tutorJson(id));
  if (req.method !== "POST") return error(res, 404, "not_found", "no such route");
  return readBody(req, res, (body) => {
    if (action === "/segment-finished") {
      if (!whole(body.index, 1000) || body.index >= l.shown) return error(res, 400, "invalid_argument", "no such segment");
      if (t.state !== "playing" && t.state !== "buffering") return error(res, 409, "conflict", "the lesson is not playing");
      t.current = body.index + 1;
      return send(res, 200, tutorJson(id, t.current >= segments.length && l.status === "completed" ? { state: "completed" } : {}));
    }
    if (action === "/interrupt") {
      if (!whole(body.segment_index, 1000) || !whole(body.offset_ms, 86_400_000) || body.segment_index >= l.shown) return error(res, 400, "invalid_argument", "bad place");
      if (t.state === "answering") {
        clearTimeout(t.timer);
        const a = t.answers.find((x) => x.id === t.active);
        if (a) a.status = "cancelled";
        t.active = null;
      } else if (t.state !== "playing" && t.state !== "buffering" && t.state !== "answer_playing" && t.state !== "interrupted") {
        return error(res, 409, "conflict", "cannot interrupt now");
      }
      if (t.state === "playing" || t.state === "buffering") t.resume = { segment_index: body.segment_index, offset_ms: body.offset_ms };
      t.current = t.resume.segment_index;
      t.state = "interrupted";
      return send(res, 200, tutorJson(id));
    }
    if (action === "/questions") {
      if (t.state !== "interrupted" && t.state !== "answer_playing" && t.state !== "completed") return error(res, 409, "conflict", "interrupt first");
      const style = body.style ?? "free";
      if (!["free", "simpler", "deeper", "example", "quiz"].includes(style)) return error(res, 400, "invalid_argument", "bad style");
      const question = typeof body.question === "string" ? body.question.trim() : "";
      if (style === "free" && question === "") return error(res, 400, "invalid_argument", "question must not be empty");
      if (Buffer.byteLength(question) > 2000) return error(res, 400, "invalid_argument", "question too long");
      const text = question !== "" ? question : { simpler: "Please explain this part more simply.", deeper: "Please go deeper.", example: "Please give an example.", quiz: "Quiz me on this." }[style];
      const answer = { id: t.next++, question: text, style, status: "pending", about: t.resume, display_text: "", spoken_text: "", audio_url: null, duration_ms: 0, error: null };
      t.answers.push(answer);
      t.active = answer.id;
      t.state = "answering";
      t.timer = setTimeout(() => {
        if (t.active !== answer.id) return;
        Object.assign(answer, { status: "ready", display_text: `Because $$V = I R$$ holds (you asked: ${text.replace(/[<>]/g, "")})`, spoken_text: "Because voltage equals current times resistance.", audio_url: `/api/v1/audio/${answerHash}.wav`, duration_ms: 1500 });
        t.active = null;
        t.state = "answer_playing";
      }, ANSWER_MS);
      return send(res, 202, tutorJson(id));
    }
    if (action === "/resume") {
      if (t.state !== "interrupted" && t.state !== "answer_playing") return error(res, 409, "conflict", "nothing to resume");
      const at = t.resume;
      t.state = "playing";
      t.current = at ? at.segment_index : t.current;
      t.resume = null;
      return send(res, 200, tutorJson(id, { resume_at: at }));
    }
    return error(res, 404, "not_found", "no such route");
  });
}


// ---- Podcast studio (API_SPECIFICATION.md, section 2d): a small copy of the real rules -------------
const POD_VOICES = { en: ["en-maya", "en-daniel", "en-eli"], hi: ["hi-asha", "hi-ravi", "hi-meera"] };
const podcasts = new Map(); // id -> podcast record
const TURN_SECONDS = 1.5;
const PAUSE_MS = 400;
const TURN_HZ = { presenter: 440, expert: 550, student: 660 };
const SCRIPT3 = [
  ["presenter", "Welcome to the show, today we ask how a battery stores energy."],
  ["student", "I always wondered what is inside one."],
  ["expert", "Two different metals sit in a chemical bath that lets charge move."],
  ["student", "So the metals are the ingredients?"],
  ["expert", "Exactly, and a wire lets the electrons travel as current."],
  ["presenter", "So to sum up, a battery turns chemical energy into current. Thanks for listening."],
];
const SCRIPT2 = [
  ["presenter", "Welcome. Today we look at how a battery stores energy."],
  ["expert", "Two different metals sit in a chemical bath that lets charge move."],
  ["presenter", "And what happens when a wire joins the two ends?"],
  ["expert", "The electrons travel through the wire, and that flow is the current."],
  ["presenter", "So a battery turns chemical energy into current."],
  ["expert", "Thank you for having me on the show."],
  ["presenter", "Thanks for listening, and see you next time."],
];

function podcastJson(id) {
  const p = podcasts.get(id);
  const turns = p.turns.map((t, i) => ({
    index: i,
    speaker: t.speaker,
    text: t.text,
    audio_url: t.hash ? `/api/v1/audio/${t.hash}.wav` : null,
    duration_ms: t.hash ? Math.round(TURN_SECONDS * 1000) : null,
  }));
  const voices = { presenter: p.voices.presenter, expert: p.voices.expert };
  if (p.hosts === 3) voices.student = p.voices.student;
  return {
    id,
    status: p.status,
    title: p.title,
    language: p.language,
    hosts: p.hosts,
    minutes: p.minutes,
    voices,
    turns,
    audio: {
      status: p.render,
      url: p.render === "done" ? `/api/v1/audio/${p.episode}.wav` : null,
      duration_ms: p.render === "done" ? p.turns.length * TURN_SECONDS * 1000 + (p.turns.length - 1) * PAUSE_MS : null,
      error: null,
    },
    word_count: p.turns.reduce((n, t) => n + t.text.split(/\s+/).length, 0),
    error: null,
    created_at: p.created,
    updated_at: p.created,
  };
}

function turnAudio(speaker, voice) {
  const bytes = wav(TURN_SECONDS, TURN_HZ[speaker] + (voice.length % 7) * 10);
  const hash = createHash("sha256").update(bytes).digest("hex");
  audio.set(hash, bytes);
  return hash;
}

function readRaw(req, then) {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => then(raw));
}

function scriptProblems(turns, hosts) {
  const problems = [];
  const roles = hosts === 3 ? ["presenter", "expert", "student"] : ["presenter", "expert"];
  if (turns.length < 6) problems.push("the script needs at least 6 turns");
  if (turns[0]?.speaker !== "presenter") problems.push("the presenter must speak first");
  if (turns[turns.length - 1]?.speaker !== "presenter") problems.push("the presenter must speak last");
  turns.forEach((t, i) => {
    if (!roles.includes(t.speaker)) problems.push(`turn ${i + 1}: this host is not in this episode`);
    if (typeof t.text !== "string" || t.text.trim() === "") problems.push(`turn ${i + 1}: is empty`);
    else if (/https?:\/\/|\*\*|\$\$/.test(t.text)) problems.push(`turn ${i + 1}: has markup, a link, an equation or a stage direction`);
    if (i > 0 && turns[i - 1].speaker === t.speaker) problems.push(`turn ${i + 1}: same speaker as the turn before`);
  });
  return problems;
}

/** Returns true when the request was a podcast request (and has been, or will be, answered). */
function handlePodcasts(req, res, url, path) {
  let match;
  if (path === "/api/v1/podcasts" && req.method === "POST") {
    readRaw(req, (raw) => {
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return error(res, 400, "invalid_argument", "the request body is not valid JSON");
      }
      if (typeof body.notes !== "string" || body.notes.trim() === "") return error(res, 400, "invalid_argument", "the notes are empty");
      const language = body.language ?? "en";
      const hosts = body.hosts ?? 3;
      const minutes = body.minutes ?? 5;
      if (!POD_VOICES[language]) return error(res, 400, "invalid_argument", "podcast language must be en or hi");
      if (hosts !== 2 && hosts !== 3) return error(res, 400, "invalid_argument", "a podcast has 2 or 3 hosts");
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 30) return error(res, 400, "invalid_argument", "length must be between 1 and 30 minutes");
      const defaults = POD_VOICES[language];
      const voices = { presenter: defaults[0], expert: defaults[1], student: defaults[2], ...(body.voices ?? {}) };
      const used = [voices.presenter, voices.expert, ...(hosts === 3 ? [voices.student] : [])];
      if (new Set(used).size !== used.length) return error(res, 400, "invalid_argument", "Each host needs a different voice, so listeners can tell them apart.");
      const id = `pod_${randomBytes(8).toString("hex")}`;
      const p = { status: "generating", title: "", language, hosts, minutes, voices, turns: [], render: "none", episode: "", created: Math.floor(Date.now() / 1000), timer: null };
      podcasts.set(id, p);
      p.timer = setTimeout(() => {
        if (p.status !== "generating") return;
        p.status = "ready";
        p.title = "How a battery works";
        p.turns = (hosts === 3 ? SCRIPT3 : SCRIPT2).map(([speaker, text]) => ({ speaker, text, hash: "" }));
      }, STEP_MS * 2);
      return send(res, 202, { id, status: "generating", links: { self: `/api/v1/podcasts/${id}` } }, { Location: `/api/v1/podcasts/${id}` });
    });
    return true;
  }
  if (path === "/api/v1/podcasts" && req.method === "GET") {
    const list = [...podcasts.entries()].reverse().map(([id, p]) => ({ id, status: p.status, title: p.title, language: p.language, hosts: p.hosts, minutes: p.minutes, turn_count: p.turns.length, created_at: p.created }));
    send(res, 200, { podcasts: list, limit: 20, offset: 0 });
    return true;
  }
  if (!(match = /^\/api\/v1\/podcasts\/(pod_[0-9a-f]{16})(\/(?:script|voices|render|render\/cancel|cancel))?$/.exec(path))) return false;
  const id = match[1];
  const sub = match[2] ?? "";
  const p = podcasts.get(id);
  if (!p) {
    error(res, 404, "not_found", "no such podcast");
    return true;
  }
  if (sub === "" && req.method === "GET") {
    send(res, 200, podcastJson(id));
    return true;
  }
  if (sub === "" && req.method === "DELETE") {
    if (p.status === "generating" || p.render === "rendering") error(res, 409, "conflict", "the podcast is still being worked on; cancel it first");
    else {
      podcasts.delete(id);
      res.writeHead(204);
      res.end();
    }
    return true;
  }
  if (sub === "/cancel" && req.method === "POST") {
    if (p.status !== "generating") return error(res, 409, "conflict", "the podcast has already finished"), true;
    clearTimeout(p.timer);
    p.status = "cancelled";
    send(res, 202, { id, status: "cancelling" });
    return true;
  }
  if (sub === "/script" && req.method === "PUT") {
    readRaw(req, (raw) => {
      if (p.status !== "ready" || p.render === "rendering") return error(res, 409, "conflict", "only a finished script can be edited");
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return error(res, 422, "invalid_script", "the script is not valid JSON");
      }
      const turns = Array.isArray(body.turns) ? body.turns : [];
      const problems = scriptProblems(turns, p.hosts);
      if (problems.length > 0) return error(res, 422, "invalid_script", problems.join("; "));
      const old = p.turns;
      p.turns = turns.map((t, i) => ({ speaker: t.speaker, text: t.text, hash: old[i] && old[i].speaker === t.speaker && old[i].text === t.text ? old[i].hash : "" }));
      p.title = String(body.title ?? p.title);
      p.render = "none";
      p.episode = "";
      send(res, 200, podcastJson(id));
    });
    return true;
  }
  if (sub === "/voices" && req.method === "PUT") {
    readRaw(req, (raw) => {
      if (p.status !== "ready" || p.render === "rendering") return error(res, 409, "conflict", "voices can be changed once the script is ready");
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return error(res, 400, "invalid_argument", "the body must be an object of voice ids");
      }
      const next = { ...p.voices, ...body };
      const used = [next.presenter, next.expert, ...(p.hosts === 3 ? [next.student] : [])];
      if (new Set(used).size !== used.length) return error(res, 400, "invalid_argument", "Each host needs a different voice, so listeners can tell them apart.");
      if (used.some((v) => !POD_VOICES[p.language].includes(v))) return error(res, 400, "invalid_argument", "that voice does not speak this language");
      p.voices = next;
      p.turns.forEach((t) => (t.hash = ""));
      p.render = "none";
      p.episode = "";
      const out = { presenter: next.presenter, expert: next.expert };
      if (p.hosts === 3) out.student = next.student;
      send(res, 200, { id, voices: out });
    });
    return true;
  }
  if (sub === "/render" && req.method === "POST") {
    if (p.status !== "ready") return error(res, 409, "conflict", "the script is not ready yet"), true;
    if (p.render === "rendering") return error(res, 409, "conflict", "the episode is already being voiced"), true;
    p.render = "rendering";
    p.episode = "";
    const step = (i) => {
      if (p.render !== "rendering") return;
      if (i >= p.turns.length) {
        const total = p.turns.length * TURN_SECONDS + ((p.turns.length - 1) * PAUSE_MS) / 1000;
        const bytes = wav(total, 500);
        p.episode = createHash("sha256").update(bytes).digest("hex");
        audio.set(p.episode, bytes);
        p.render = "done";
        return;
      }
      if (!p.turns[i].hash) p.turns[i].hash = turnAudio(p.turns[i].speaker, p.voices[p.turns[i].speaker]);
      setTimeout(() => step(i + 1), STEP_MS);
    };
    setTimeout(() => step(0), STEP_MS);
    send(res, 202, { id, audio: { status: "rendering" }, links: { events: `/api/v1/podcasts/${id}/events` } });
    return true;
  }
  if (sub === "/render/cancel" && req.method === "POST") {
    if (p.render !== "rendering") return error(res, 409, "conflict", "the episode is not being voiced"), true;
    p.render = "cancelled";
    send(res, 202, { id, audio: { status: "cancelling" } });
    return true;
  }
  error(res, 404, "not_found", "no such route");
  return true;
}

// ---- Long sessions, library, progress, bookmarks (API_SPECIFICATION.md, sections 2e-2g) --------------
const sessions = new Map(); // id -> record
const progressStore = new Map(); // "kind/id" -> progress
const bookmarkStore = new Map(); // id -> bookmark
const SESSION_PARTS = [
  ["Voltage and current", "What voltage and current are and how they relate."],
  ["Resistance", "How resistance limits the current in a circuit."],
  ["Putting it together", "Ohm's law used on a small worked circuit."],
];
const hex16 = () => randomBytes(8).toString("hex");

function sessionJson(id) {
  const r = sessions.get(id);
  return {
    id,
    status: r.status,
    title: r.title,
    language: r.language,
    level: "school",
    voice: "",
    minutes: r.minutes,
    planned_minutes: r.title === "" ? 0 : SESSION_PARTS.length * 7,
    playing_part: r.playing,
    parts: r.title === "" ? [] : r.parts.map((p, index) => ({ index, title: SESSION_PARTS[index][0], focus: SESSION_PARTS[index][1], minutes: 7, status: p.status, lesson_id: p.lesson })),
    error: null,
    created_at: r.created,
    updated_at: r.created,
  };
}

function sessionStep(id) {
  const r = sessions.get(id);
  if (!r || r.status === "cancelled") return;
  if (r.title === "") {
    r.title = "Ohm's law in three parts";
    r.status = "running";
  }
  const next = r.parts.findIndex((p) => p.status !== "ready");
  if (next === -1) {
    r.status = "completed";
    return;
  }
  const part = r.parts[next];
  if (next <= r.playing + 1) {
    // a part is written in one step: its lesson exists, with all segments
    if (part.status === "pending") {
      part.status = "generating";
    } else {
      const lid = `lsn_${hex16()}`;
      lessons.set(lid, { status: "completed", title: SESSION_PARTS[next][0], shown: segments.length, language: r.language, level: "school", voice: "", created: r.created, session: id });
      part.lesson = lid;
      part.status = "ready";
      if (r.parts.every((p) => p.status === "ready")) r.status = "completed";
    }
  }
  if (r.status === "running") r.timer = setTimeout(() => sessionStep(id), STEP_MS);
}

function itemExists(kind, id) {
  return kind === "lesson" ? lessons.has(id) && !lessons.get(id).session : kind === "podcast" ? podcasts.has(id) : sessions.has(id);
}

function progressJson(prog) {
  return prog ? { part: prog.part, segment: prog.segment, offset_ms: prog.offset_ms, completed: prog.completed, updated_at: prog.updated_at } : null;
}

function dropItem(kind, id) {
  progressStore.delete(`${kind}/${id}`);
  for (const [bid, b] of bookmarkStore) if (b.item_id === id) bookmarkStore.delete(bid);
}

/** Returns true when the request belongs to sessions, library, progress or bookmarks. */
function handleLongForm(req, res, url, path) {
  let match;
  if (path === "/api/v1/sessions" && req.method === "POST") {
    readRaw(req, (raw) => {
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return error(res, 400, "invalid_argument", "the request body is not valid JSON");
      }
      if (typeof body.notes !== "string" || body.notes.trim() === "") return error(res, 400, "invalid_argument", "notes must not be empty");
      const minutes = body.minutes ?? 20;
      if (!Number.isInteger(minutes) || minutes < 6 || minutes > 60) return error(res, 400, "invalid_argument", "minutes must be from 6 to 60");
      const id = `ses_${hex16()}`;
      sessions.set(id, { status: "planning", title: "", language: body.language ?? "en", minutes, playing: 0, created: Math.floor(Date.now() / 1000), parts: SESSION_PARTS.map(() => ({ status: "pending", lesson: null })), timer: null });
      sessions.get(id).timer = setTimeout(() => sessionStep(id), STEP_MS);
      send(res, 202, { id, status: "planning", links: { self: `/api/v1/sessions/${id}` } });
    });
    return true;
  }
  if (path === "/api/v1/sessions" && req.method === "GET") {
    const list = [...sessions.entries()].reverse().map(([id, r]) => ({ id, status: r.status, title: r.title, language: r.language, minutes: r.minutes, parts: r.parts.length, parts_ready: r.parts.filter((p) => p.status === "ready").length, created_at: r.created }));
    send(res, 200, { sessions: list });
    return true;
  }
  if ((match = /^\/api\/v1\/sessions\/(ses_[0-9a-f]{16})(\/(?:cancel|resume|position))?$/.exec(path))) {
    const id = match[1];
    const r = sessions.get(id);
    if (!r) return error(res, 404, "not_found", "no such session"), true;
    const sub = match[2];
    if (!sub && req.method === "GET") return send(res, 200, sessionJson(id)), true;
    if (!sub && req.method === "DELETE") {
      if (r.status === "running" || r.status === "planning") return error(res, 409, "conflict", "the session is still being written"), true;
      for (const part of r.parts) if (part.lesson) lessons.delete(part.lesson);
      sessions.delete(id);
      dropItem("session", id);
      return send(res, 200, { deleted: id, audio_files_removed: 0, audio_files_kept: 0 }), true;
    }
    if (sub === "/cancel" && req.method === "POST") {
      if (r.status !== "running" && r.status !== "planning") return error(res, 409, "conflict", "the session is already finished"), true;
      clearTimeout(r.timer);
      r.status = "cancelled";
      return send(res, 202, { id, status: "cancelling" }), true;
    }
    if (sub === "/resume" && req.method === "POST") {
      if (r.status !== "failed" && r.status !== "cancelled") return error(res, 409, "conflict", "nothing to resume"), true;
      r.status = "running";
      r.parts.forEach((p) => p.status !== "ready" && (p.status = "pending"));
      r.timer = setTimeout(() => sessionStep(id), STEP_MS);
      return send(res, 202, { id, status: "running" }), true;
    }
    if (sub === "/position" && req.method === "PUT") {
      readRaw(req, (raw) => {
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          body = null;
        }
        if (!body || !Number.isInteger(body.part) || body.part < 0) return error(res, 400, "invalid_argument", 'send {"part": n} with n a whole number from 0');
        r.playing = Math.min(body.part, r.parts.length - 1);
        if (r.status === "running" && !r.timer) r.timer = setTimeout(() => sessionStep(id), STEP_MS);
        send(res, 200, { id, part: r.playing });
      });
      return true;
    }
    return error(res, 404, "not_found", "no such route"), true;
  }
  if (path === "/api/v1/library" && req.method === "GET") {
    const q = (url.searchParams.get("q") ?? "").toLowerCase();
    const kind = url.searchParams.get("kind");
    const inProgress = url.searchParams.get("filter") === "in_progress";
    const items = [];
    for (const [id, l] of lessons) if (!l.session) items.push({ kind: "lesson", id, title: l.title, language: l.language, status: l.status, created_at: l.created, duration_ms: l.shown * 2000, parts: 1 });
    for (const [id, p] of podcasts) items.push({ kind: "podcast", id, title: p.title, language: p.language, status: p.status, created_at: p.created, duration_ms: 0, parts: 1 });
    for (const [id, r] of sessions) items.push({ kind: "session", id, title: r.title, language: r.language, status: r.status, created_at: r.created, duration_ms: r.minutes * 60000, parts: r.parts.length });
    const out = items
      .filter((i) => (kind === null || i.kind === kind) && i.title.toLowerCase().includes(q))
      .map((i) => ({ ...i, bookmarks: [...bookmarkStore.values()].filter((b) => b.item_id === i.id).length, progress: progressJson(progressStore.get(`${i.kind}/${i.id}`)) }))
      .filter((i) => !inProgress || (i.progress && !i.progress.completed))
      .reverse();
    send(res, 200, { items: out });
    return true;
  }
  if ((match = /^\/api\/v1\/progress\/(lesson|podcast|session)\/([a-z]{3}_[0-9a-f]{16})$/.exec(path))) {
    const [, kind, id] = match;
    if (!itemExists(kind, id)) return error(res, 404, "not_found", "no such item"), true;
    if (req.method === "GET") return send(res, 200, { progress: progressJson(progressStore.get(`${kind}/${id}`)) }), true;
    if (req.method === "PUT") {
      readRaw(req, (raw) => {
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          body = null;
        }
        const whole = (v) => v === undefined || (Number.isInteger(v) && v >= 0);
        if (!body || !whole(body.part) || !whole(body.segment) || !whole(body.offset_ms)) return error(res, 400, "invalid_argument", "part, segment and offset_ms must be whole numbers from 0");
        const prog = { part: body.part ?? 0, segment: body.segment ?? 0, offset_ms: body.offset_ms ?? 0, completed: body.completed === true, updated_at: Math.floor(Date.now() / 1000) };
        progressStore.set(`${kind}/${id}`, prog);
        if (kind === "session") {
          const r = sessions.get(id);
          r.playing = Math.min(prog.part, r.parts.length - 1);
          if (r.status === "running" && !r.timer) r.timer = setTimeout(() => sessionStep(id), STEP_MS);
        }
        send(res, 200, { progress: progressJson(prog) });
      });
      return true;
    }
  }
  if (path === "/api/v1/bookmarks" && req.method === "POST") {
    readRaw(req, (raw) => {
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        body = null;
      }
      if (!body || !["lesson", "podcast", "session"].includes(body.kind) || !itemExists(body.kind, body.id)) return error(res, 404, "not_found", "no such item");
      if (typeof body.note !== "string" || body.note.length > 200) return error(res, 400, "invalid_argument", "the note is at most 200 characters");
      const b = { id: `bm_${hex16()}`, kind: body.kind, item_id: body.id, part: body.part ?? 0, segment: body.segment ?? 0, offset_ms: body.offset_ms ?? 0, note: body.note, created_at: Math.floor(Date.now() / 1000) };
      bookmarkStore.set(b.id, b);
      send(res, 201, b);
    });
    return true;
  }
  if (path === "/api/v1/bookmarks" && req.method === "GET") {
    const id = url.searchParams.get("id");
    send(res, 200, { bookmarks: [...bookmarkStore.values()].filter((b) => b.item_id === id && b.kind === url.searchParams.get("kind")) });
    return true;
  }
  if ((match = /^\/api\/v1\/bookmarks\/(bm_[0-9a-f]{16})$/.exec(path)) && req.method === "DELETE") {
    if (!bookmarkStore.delete(match[1])) return error(res, 404, "not_found", "no such bookmark"), true;
    send(res, 200, { deleted: match[1] });
    return true;
  }
  if ((match = /^\/api\/v1\/lessons\/(lsn_[0-9a-f]{16})$/.exec(path)) && req.method === "DELETE") {
    const l = lessons.get(match[1]);
    if (!l) return error(res, 404, "not_found", "no such lesson"), true;
    if (l.session) return error(res, 409, "conflict", "this lesson belongs to a session"), true;
    if (l.status === "generating") return error(res, 409, "conflict", "the lesson is still being generated"), true;
    lessons.delete(match[1]);
    dropItem("lesson", match[1]);
    send(res, 200, { deleted: match[1], audio_files_removed: 0, audio_files_kept: 3 });
    return true;
  }
  return false;
}

// Cross-origin access like the real server's PODCLASS_CORS_ORIGINS: only the listed origins, echoed back,
// preflight answered, nothing sent to anyone else.
const CORS_ORIGINS = (process.env.MOCK_CORS_ORIGINS ?? "http://127.0.0.1:4173").split(",");

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  const path = url.pathname;
  let match;

  const origin = req.headers.origin;
  if (typeof origin === "string" && CORS_ORIGINS.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Expose-Headers", "X-Request-Id, Retry-After, Content-Range, Accept-Ranges, Content-Length");
    if (req.method === "OPTIONS") {
      res.writeHead(204, { "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE", "Access-Control-Allow-Headers": "Content-Type, Last-Event-ID, Range", "Access-Control-Max-Age": "600" });
      return res.end();
    }
  } else if (req.method === "OPTIONS") {
    return error(res, 403, "forbidden", "this origin may not call the API");
  }

  if (req.method === "GET" && path === "/api/v1/health") return send(res, 200, { status: "ok", service: "podclass-mock" });
  if (req.method === "GET" && path === "/api/v1/auth/me") return send(res, 200, { required: false, user: null });
  if (req.method === "GET" && path === "/api/v1/languages") {
    return send(res, 200, { languages: [
      { code: "en", name: "English", native_name: "English", region: "Global", speech: true },
      { code: "hi", name: "Hindi", native_name: "हिन्दी", region: "India", speech: true },
    ] });
  }
  if (req.method === "GET" && path === "/api/v1/shared/shr_0123456789abcdef0123456789abcdef") {
    return send(res, 200, { title: "Ohm's law", language: "en", level: "school", parts: [{ index: 0, display_text: "Voltage pushes current.", audio_url: null, duration_ms: 0 }] });
  }
  if (req.method === "GET" && path === "/api/v1/status") {
    return send(res, 200, { llm: { providers: ["gemini"], gemini_model: "mock-model", gemini_key_set: true, gemini_key_kind: "AQ", gemini_key_length: 53, groq_key_set: false, timeout_seconds: 120 },
      speech: { on: true, hindi: true, languages: ["en", "hi"], cloud: false }, listening: { on: true, hindi: false, languages: ["en"] }, photo_reading: true });
  }
  if (req.method === "GET" && path === "/api/v1/status/calls") return send(res, 200, { calls: [{ at: 1766400000, kind: "lesson", target: "mock-model", outcome: "ok", ms: 1800 }, { at: 1766400060, kind: "tts", target: "mock-tts", outcome: "timeout", ms: 75000 }] });
  if (req.method === "GET" && path === "/api/v1/status/usage") return send(res, 200, { models: [{ kind: "tts", model: "mock-tts", used: 10, limit: 10, exhausted: true }, { kind: "lesson", model: "mock-model", used: 12, limit: null, exhausted: false }] });
  if (req.method === "GET" && /^\/api\/v1\/lessons\/lsn_[0-9a-f]{16}\/share$/.test(path)) return send(res, 200, { shared: false });
  if (req.method === "POST" && path === "/api/v1/live/turn") return send(res, 200, { say: "Hi! Lovely to meet you. Shall we talk about your podcast idea?", explain: "", correction: "", audio_url: null, duration_ms: 0, voice: "", note: "", timings_ms: { llm: 5, tts: 0 } });
  if (req.method === "POST" && path === "/api/v1/live/speak") return send(res, 200, { audio_url: null, duration_ms: 0, voice: "", note: "", timings_ms: { tts: 1 } });
  if (req.method === "GET" && path === "/api/v1/live/characters") {
    return send(res, 200, { characters: [{ id: "mira", name: "Mira", tagline: "Patient and curious" }, { id: "arjun", name: "Arjun", tagline: "Quick and playful" }] });
  }
  if (req.method === "GET" && path === "/api/v1/own-voices") {
    return send(res, 200, { addon_ready: false, addon_languages: [], voices: [], max_per_person: 5 });
  }
  if (req.method === "GET" && path === "/api/v1/own-voices/consent") {
    return send(res, 200, { statement: "I, Test, agree that this voice may be used only by me." });
  }
  if (handlePodcasts(req, res, url, path)) return;
  if (handleLongForm(req, res, url, path)) return;

  if (req.method === "POST" && path === "/api/v1/lessons") {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return error(res, 400, "invalid_argument", "the request body is not valid JSON");
      }
      if (typeof body.notes !== "string" || body.notes.trim() === "") return error(res, 400, "invalid_argument", "notes must not be empty");
      const lang = body.language ?? "en";
      const spoken = lang === "hinglish" ? "hi" : lang;
      const voice = body.voice ?? "";
      if (voice !== "" && !VOICES.some((v) => v.id === voice && v.language === spoken)) return error(res, 400, "invalid_argument", "that voice does not speak this language");
      const id = "lsn_" + randomBytes(8).toString("hex");
      lessons.set(id, { status: "generating", title: "", shown: 0, language: lang, voice: voice || DEFAULT_VOICE[spoken], level: body.level ?? "undergraduate", created: Math.floor(Date.now() / 1000) });
      advance(id);
      send(res, 202, { id, status: "generating", links: { self: `/api/v1/lessons/${id}` } }, { Location: `/api/v1/lessons/${id}` });
    });
    return;
  }

  if ((match = /^\/api\/v1\/lessons\/(lsn_[0-9a-f]{16})\/tutor(\/(?:segment-finished|interrupt|questions|resume))?$/.exec(path))) {
    return tutorRoute(req, res, match[1], match[2] ?? "");
  }

  if (req.method === "GET" && (match = /^\/api\/v1\/lessons\/(lsn_[0-9a-f]{16})$/.exec(path))) {
    return lessons.has(match[1]) ? send(res, 200, lessonJson(match[1])) : error(res, 404, "not_found", "no such lesson");
  }

  if (req.method === "POST" && (match = /^\/api\/v1\/lessons\/(lsn_[0-9a-f]{16})\/cancel$/.exec(path))) {
    const l = lessons.get(match[1]);
    if (!l) return error(res, 404, "not_found", "no such lesson");
    if (l.status !== "generating") return error(res, 409, "conflict", "the lesson already finished");
    l.status = "cancelled";
    clearTimeout(l.timer);
    return send(res, 202, { id: match[1], status: "cancelling" });
  }

  if (req.method === "GET" && (match = /^\/api\/v1\/lessons\/(lsn_[0-9a-f]{16})\/events$/.exec(path))) {
    const id = match[1];
    if (!lessons.has(id)) return error(res, 404, "not_found", "no such lesson");
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", "X-Accel-Buffering": "no" });
    res.write("retry: 3000\n\n");
    let last = Number(req.headers["last-event-id"] ?? 0) || 0;
    const tick = setInterval(() => {
      const all = events(id);
      all.forEach(([name, data], i) => {
        if (i + 1 > last) res.write(`id: ${i + 1}\nevent: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
      });
      last = Math.max(last, all.length);
      if (["lesson.completed", "lesson.cancelled"].includes(all.at(-1)?.[0] ?? "")) {
        clearInterval(tick);
        res.end();
      }
    }, 50);
    req.on("close", () => clearInterval(tick));
    return;
  }

  // ---- photos (Phase 7): the same rules as the real server, in miniature ----
  if (req.method === "POST" && path === "/api/v1/images") {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const bytes = Buffer.concat(chunks);
      const jpeg = bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
      const png = bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      if (!jpeg && !png) return error(res, 400, "invalid_argument", "This is not a JPEG or PNG image.");
      const id = "img_" + randomBytes(8).toString("hex");
      images.set(id, { bytes, type: jpeg ? "image/jpeg" : "image/png" });
      send(res, 201, { id, format: jpeg ? "jpeg" : "png", width: 640, height: 480, bytes: bytes.length, exif_orientation: 6, removed_bytes: 0, links: { self: `/api/v1/images/${id}` } });
    });
    return;
  }
  if ((match = /^\/api\/v1\/images\/(img_[0-9a-f]{16})(\/ocr)?$/.exec(path))) {
    const id = match[1];
    if (match[2] && req.method === "POST") {
      req.resume();
      if (!images.has(id)) return error(res, 404, "not_found", "no such image");
      ocrCalls.push({ id, query: url.search });
      return send(res, 200, {
        image: id,
        engine: "mock",
        needs_review_count: 2,
        blocks: [
          { kind: "text", text: "Newton's second law", confidence: 0.97, needs_review: false },
          { kind: "text", text: "Force equals mass tines acceleration", confidence: 0.5, needs_review: true },
          { kind: "math", text: "F = m a", confidence: 1, needs_review: true },
        ],
      });
    }
    if (!match[2] && req.method === "GET") {
      const image = images.get(id);
      if (!image) return error(res, 404, "not_found", "no such image");
      res.writeHead(200, { "Content-Type": image.type, "Cache-Control": "no-store" });
      return res.end(image.bytes);
    }
    if (!match[2] && req.method === "DELETE") {
      images.delete(id);
      res.writeHead(204);
      return res.end();
    }
  }
  // ---- speech to text (Phase 7): checks the WAV shape like the real server, answers with fixed words ----
  if (req.method === "GET" && path === "/api/v1/stt") return send(res, 200, { available: true, languages: ["en", "hi"] });
  if (req.method === "POST" && path === "/api/v1/stt") {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const b = Buffer.concat(chunks);
      const ok = b.length > 44 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WAVE" && b.readUInt16LE(20) === 1 && b.readUInt16LE(22) === 1 && b.readUInt32LE(24) === 16000 && b.readUInt16LE(34) === 16;
      if (!ok) return error(res, 400, "invalid_argument", "The recording must be 16-bit PCM WAV, mono, 16000 Hz.");
      const seconds = (b.length - 44) / 32000;
      sttCalls.push({ seconds, query: url.search, contentType: req.headers["content-type"] });
      send(res, 200, { text: "why does the current double", language: "en", duration_ms: Math.round(seconds * 1000), engine: "mock" });
    });
    return;
  }
  if (req.method === "GET" && path === "/__test/stt") return send(res, 200, { calls: sttCalls });
  if (req.method === "GET" && path === "/__test/images") return send(res, 200, { stored: images.size, ocr_calls: ocrCalls });

  if (req.method === "GET" && path === "/api/v1/voices") {
    return send(res, 200, { voices: VOICES, default_voice: DEFAULT_VOICE }, { "Cache-Control": "no-store" });
  }
  if (req.method === "GET" && (match = /^\/api\/v1\/voices\/([a-z-]{1,40})\/preview$/.exec(path))) {
    const v = VOICES.find((x) => x.id === match[1]);
    if (!v) return error(res, 404, "not_found", "no such voice");
    return send(res, 200, { voice: v.id, audio_url: `/api/v1/audio/${answerHash}.wav`, duration_ms: 1500 });
  }
  if (req.method === "GET" && (match = /^\/api\/v1\/audio\/([0-9a-f]{64})\.wav$/.exec(path))) {
    const bytes = audio.get(match[1]);
    if (!bytes) return error(res, 404, "not_found", "no such audio");
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
    const base = { "Content-Type": "audio/wav", "Accept-Ranges": "bytes", ETag: `"${match[1]}"`, "Cache-Control": "public, max-age=31536000, immutable" };
    if (range && (range[1] !== "" || range[2] !== "")) {
      let first = range[1] === "" ? bytes.length - Number(range[2]) : Number(range[1]);
      let last = range[1] === "" || range[2] === "" ? bytes.length - 1 : Math.min(Number(range[2]), bytes.length - 1);
      if (first >= bytes.length || first > last) {
        res.writeHead(416, { ...base, "Content-Range": `bytes */${bytes.length}` });
        return res.end();
      }
      res.writeHead(206, { ...base, "Content-Range": `bytes ${first}-${last}/${bytes.length}`, "Content-Length": last - first + 1 });
      return res.end(bytes.subarray(first, last + 1));
    }
    res.writeHead(200, { ...base, "Content-Length": bytes.length });
    return res.end(bytes);
  }

  return error(res, 404, "not_found", "no such route");
});

server.listen(PORT, "127.0.0.1", () => console.log(`mock backend on http://127.0.0.1:${PORT}`));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(0));
