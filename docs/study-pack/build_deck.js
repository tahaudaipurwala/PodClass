// Builds PodClass-Interview-Deck.pptx.   Run from docs/study-pack:  node build_deck.js
const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");
const fa = require("react-icons/fa");
const path = require("path");
const SKILL = process.env.PPTX_SKILL || require("fs").readdirSync("/root/.claude/skills/synced").map((d) => `/root/.claude/skills/synced/${d}/pptx`).find((p) => require("fs").existsSync(p + "/scripts/apply_theme.js"));
const { applyTheme } = require(path.join(SKILL, "scripts/apply_theme.js"));

const THEME = {
  name: "PodClass",
  headFontFace: "Cambria",
  bodyFontFace: "Calibri",
  colors: { dk1: "14213D", lt1: "FFFFFF", dk2: "1C5D7A", lt2: "F2F5F9", accent1: "FCA311", accent2: "1C7293", accent3: "2E8B6A", accent4: "C26A0B", accent5: "B3261E", accent6: "6B7A8F", hlink: "1C5D7A", folHlink: "6B7A8F" },
};
const pres = new pptxgen();
pres.layout = "LAYOUT_16x9"; // 10 x 5.625 in
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
pres.title = "PodClass: interview walkthrough";
pres.author = "Generated from the PodClass repository";
const C = pres.SchemeColor;

pres.defineSlideMaster({
  title: "DARK", background: { color: C.text1 },
  objects: [],
  slideNumber: undefined,
});
pres.defineSlideMaster({
  title: "CONTENT", background: { color: C.background1 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: 0.5, y: 0.3, w: 9, h: 0.8, fontSize: 30, bold: true, color: C.text1, fontFace: THEME.headFontFace, margin: 0, valign: "middle", align: "left" }, text: "" } },
  ],
  slideNumber: { x: 9.1, y: 5.25, w: 0.5, h: 0.25, fontSize: 10, color: C.accent6, align: "right" },
});

async function icon(Comp, color = "FFFFFF", size = 256) {
  const svg = ReactDOMServer.renderToStaticMarkup(React.createElement(Comp, { color: "#" + color, size: String(size) }));
  const buf = await sharp(Buffer.from(svg)).png().toBuffer();
  return "image/png;base64," + buf.toString("base64");
}
const shadow = () => ({ type: "outer", color: "000000", blur: 6, offset: 2, angle: 90, opacity: 0.12 });

async function circleIcon(slide, Comp, x, y, d, fill = C.accent2, name = "icon") {
  slide.addShape(pres.ShapeType.ellipse, { x, y, w: d, h: d, fill: { color: fill }, line: { color: fill }, objectName: name + " circle" });
  slide.addImage({ data: await icon(Comp), x: x + d * 0.25, y: y + d * 0.25, w: d * 0.5, h: d * 0.5, altText: name });
}
function card(slide, x, y, w, h, fill = C.background2, name = "card") {
  slide.addShape(pres.ShapeType.roundRect, { x, y, w, h, rectRadius: 0.08, fill: { color: fill }, line: { color: fill }, shadow: shadow(), objectName: name });
}
function bullets(items, opts = {}) {
  return items.map((t, i) => ({ text: t, options: { bullet: true, breakLine: i < items.length - 1, paraSpaceAfter: opts.gap ?? 6 } }));
}
function addTitle(slide, text) { slide.addText(text, { placeholder: "title" }); }
function footnote(slide, text) {
  slide.addText(text, { x: 0.5, y: 5.2, w: 8.4, h: 0.3, fontSize: 10, color: C.accent6, margin: 0, isTextBox: true, objectName: "footnote" });
}

(async () => {
  // ---------- 1 title
  let s = pres.addSlide({ masterName: "DARK" });
  await circleIcon(s, fa.FaHeadphones, 0.6, 0.9, 1.0, C.accent1, "Headphones");
  s.addText("PodClass", { x: 0.6, y: 2.1, w: 8.8, h: 1.0, fontFace: THEME.headFontFace, fontSize: 54, bold: true, color: C.background1, margin: 0, isTextBox: true });
  s.addText("An AI interactive audio tutor: how it was built, how it was tested, and what is still unproven", { x: 0.6, y: 3.1, w: 8.2, h: 0.9, fontSize: 22, color: C.background2, margin: 0, isTextBox: true });
  s.addText("Interview walkthrough  ·  Phases 0 to 11  ·  14 December 2026", { x: 0.6, y: 4.6, w: 8.8, h: 0.4, fontSize: 14, color: C.accent1, margin: 0, isTextBox: true });
  s.addNotes("Open with one sentence: PodClass turns notes into a spoken lesson you can interrupt. Then say the deck is honest: each phase slide ends with what was proven and what was not.");

  // ---------- 2 what it does
  s = pres.addSlide({ masterName: "CONTENT" });
  addTitle(s, "What PodClass does");
  const rows = [
    [fa.FaCamera, "Notes in, any way", "Type or paste text, photograph a page, or ask by voice."],
    [fa.FaPodcast, "Audio out, three shapes", "A spoken lesson, a multi-host podcast, or a 20+ minute session."],
    [fa.FaHandPaper, "Interrupt and ask", "Stop the audio, ask a question, hear the answer, resume at the same second."],
  ];
  for (let i = 0; i < rows.length; i++) {
    const y = 1.4 + i * 1.2;
    await circleIcon(s, rows[i][0], 0.5, y, 0.8, C.accent2, rows[i][1]);
    s.addText(rows[i][1], { x: 1.5, y, w: 4.6, h: 0.35, fontSize: 18, bold: true, color: C.text1, margin: 0, isTextBox: true });
    s.addText(rows[i][2], { x: 1.5, y: y + 0.38, w: 4.6, h: 0.65, fontSize: 14, color: C.text2, margin: 0, valign: "top", isTextBox: true });
  }
  card(s, 6.5, 1.4, 3.0, 3.5, C.background2, "facts card");
  s.addText("Built on", { x: 6.7, y: 1.55, w: 2.6, h: 0.35, fontSize: 18, bold: true, color: C.text1, margin: 0, isTextBox: true });
  s.addText(bullets(["English and Hindi/Hinglish", "Original synthetic voices only", "Free-first: free model tiers, offline voices", "Web app, installable (PWA), Android and iOS projects"], { gap: 8 }), { x: 6.7, y: 2.0, w: 2.65, h: 2.8, fontSize: 14, color: C.text1, margin: 0, valign: "top", isTextBox: true });
  s.addNotes("Modules A to I in the plan: lessons, tutor, languages, voices, photo, speech input, podcast, long sessions, offline/mobile.");

  // ---------- 3 status
  s = pres.addSlide({ masterName: "CONTENT" });
  addTitle(s, "Where the project stands");
  const stats = [["12", "phases built and reviewed"], ["588", "backend tests (562 unit + 26 integration)"], ["380", "web tests (323 unit + 57 browser)"], ["0", "known npm vulnerabilities; no secrets in Git history"]];
  stats.forEach((st, i) => {
    const x = 0.5 + i * 2.28;
    card(s, x, 1.4, 2.1, 2.2, C.background2, "stat " + st[0]);
    s.addText(st[0], { x, y: 1.5, w: 2.1, h: 0.9, fontFace: THEME.headFontFace, fontSize: 48, bold: true, color: C.accent2, align: "center", margin: 0, isTextBox: true });
    s.addText(st[1], { x: x + 0.15, y: 2.45, w: 1.8, h: 1.0, fontSize: 14, color: C.text1, align: "center", margin: 0, valign: "top", isTextBox: true });
  });
  card(s, 0.5, 3.85, 9.0, 1.15, C.background2, "honest strip");
  s.addText([{ text: "Not yet proven: ", options: { bold: true, color: C.accent5 } }, { text: "a real phone, a live production model, a human listener, a screen reader, a running container. All automated runs on Linux used fake language models.", options: { color: C.text1 } }], { x: 0.7, y: 3.9, w: 8.6, h: 1.05, fontSize: 15, margin: 0, valign: "middle", isTextBox: true });
  s.addNotes("Backend tests run under AddressSanitizer, UBSan and ThreadSanitizer. Web tests: Vitest and Playwright (Chromium).");

  // ---------- 4 architecture
  s = pres.addSlide({ masterName: "CONTENT" });
  addTitle(s, "Architecture in one picture");
  const box = (x, y, w, h, text, fill, color = C.background1, size = 13, name = "box") => {
    s.addShape(pres.ShapeType.roundRect, { x, y, w, h, rectRadius: 0.06, fill: { color: fill }, line: { color: fill }, objectName: name });
    s.addText(text, { x, y, w, h, fontSize: size, color, bold: true, align: "center", valign: "middle", margin: 0.04, isTextBox: true });
  };
  const arrow = (x1, y1, x2, y2) => s.addShape(pres.ShapeType.line, { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1), line: { color: C.accent6, width: 2, endArrowType: "triangle" } });
  box(0.5, 1.5, 1.9, 1.5, "Client\nReact PWA\nCapacitor apps", C.accent2);
  box(2.8, 1.5, 1.6, 1.5, "Proxy\nTLS, static files,\nSSE unbuffered", C.accent6);
  arrow(2.4, 2.25, 2.8, 2.25); arrow(4.4, 2.25, 4.8, 2.25);
  s.addShape(pres.ShapeType.roundRect, { x: 4.8, y: 1.3, w: 2.6, h: 3.7, rectRadius: 0.06, fill: { color: C.background2 }, line: { color: C.accent2, width: 1.5 }, objectName: "backend frame" });
  s.addText("C++20 backend", { x: 4.8, y: 1.33, w: 2.6, h: 0.3, fontSize: 13, bold: true, color: C.accent2, align: "center", margin: 0, isTextBox: true });
  box(4.95, 1.7, 2.3, 0.6, "Router + gateway\n(limits, rate limit, CORS)", C.dk2 ?? C.text2, C.background1, 11, "gateway");
  box(4.95, 2.4, 2.3, 0.6, "Job pool + services\n(lesson, tutor, podcast, session)", C.text2, C.background1, 11, "services");
  box(4.95, 3.1, 1.1, 0.8, "SQLite", C.accent3, C.background1, 12, "db");
  box(6.15, 3.1, 1.1, 0.8, "Audio store\nsha256.wav", C.accent3, C.background1, 11, "audio");
  box(4.95, 4.05, 2.3, 0.8, "Interfaces: ILLMProvider, ITTSEngine, ISTTEngine, IOCREngine", C.accent6, C.background1, 10, "interfaces");
  arrow(7.4, 3.2, 7.9, 3.2);
  const prov = [["LLM chain\nGemini, Groq, local", 1.5], ["Kokoro voices\n(offline, sherpa-onnx)", 2.5], ["Whisper STT\n(offline)", 3.5], ["Vision OCR\n(Gemini)", 4.5]];
  prov.forEach((p) => box(7.9, p[1] - 0.05, 1.6, 0.85, p[0], C.accent1, C.text1, 11, "provider"));
  footnote(s, "Only the backend holds API keys. Every external service sits behind an interface, so tests use fakes.");
  s.addNotes("Say: the interfaces are the key design decision. They make providers swappable (free-first with a fallback chain) and let tests run with fakes. The proxy and container files exist but were never run.");

  // ---------- 5 flow
  s = pres.addSlide({ masterName: "CONTENT" });
  addTitle(s, "One lesson, end to end");
  const steps = [["1", "POST notes", "Server stores a lesson, answers 202 with an id"], ["2", "Job runs", "Worker builds the prompt; student text is wrapped as data"], ["3", "Validate", "Model JSON checked against the schema; one repair attempt"], ["4", "Voice", "Each segment becomes a content-hashed WAV"], ["5", "Stream and play", "SSE events reach the browser; player queues parts"]];
  steps.forEach((st, i) => {
    const x = 0.5 + i * 1.82;
    card(s, x, 1.5, 1.68, 2.6, C.background2, "step " + st[0]);
    s.addShape(pres.ShapeType.ellipse, { x: x + 0.54, y: 1.65, w: 0.6, h: 0.6, fill: { color: C.accent1 }, line: { color: C.accent1 }, objectName: "number " + st[0] });
    s.addText(st[0], { x: x + 0.54, y: 1.65, w: 0.6, h: 0.6, fontSize: 20, bold: true, color: C.text1, align: "center", valign: "middle", margin: 0, isTextBox: true });
    s.addText(st[1], { x: x + 0.08, y: 2.35, w: 1.52, h: 0.4, fontSize: 15, bold: true, color: C.text1, align: "center", margin: 0, isTextBox: true });
    s.addText(st[2], { x: x + 0.1, y: 2.8, w: 1.48, h: 1.25, fontSize: 13, color: C.text1, align: "center", valign: "top", margin: 0, isTextBox: true });
  });
  footnote(s, "After a restart the stored events are replayed; the browser resumes with Last-Event-ID.");
  s.addNotes("Browsers forbid autoplay, so the first play is the student pressing Listen. After that the player advances by itself and shows 'waiting' if the next part is not ready.");

  // ---------- 6 tech choices
  s = pres.addSlide({ masterName: "CONTENT" });
  addTitle(s, "Technology choices and why");
  const hdr = (t) => ({ text: t, options: { bold: true, color: C.background1, fill: { color: C.text1 }, fontSize: 13 } });
  const cell = (t, b = false) => ({ text: t, options: { fontSize: 12, bold: b, color: C.text1 } });
  s.addTable([
    [hdr("Layer"), hdr("Choice"), hdr("Why")],
    [cell("Backend", true), cell("C++20, cpp-httplib, SQLite"), cell("Brief asked for C++20; one binary; no database server")],
    [cell("Language model", true), cell("Gemini, Groq, local fallback"), cell("Free-first; one provider failing is not fatal")],
    [cell("Voices", true), cell("Kokoro via sherpa-onnx; espeak-ng for Hindi"), cell("Free, offline; GPL tool kept as a separate program")],
    [cell("Speech input", true), cell("Whisper (offline)"), cell("Free; 6.5% word error on a small English set")],
    [cell("Web app", true), cell("React 19, strict TypeScript, Vite, KaTeX"), cell("Validated API client; safe maths rendering")],
    [cell("Mobile", true), cell("PWA plus Capacitor shells"), cell("One code base; no store needed for the PWA")],
  ], { x: 0.5, y: 1.35, w: 9.0, colW: [1.7, 3.4, 3.9], rowH: 0.52, border: { type: "solid", color: "D0D7E0", pt: 0.75 }, valign: "middle", fill: { color: C.background1 } });
  footnote(s, "Decisions are recorded as ADRs 0001 to 0007 in the repository.");
  s.addNotes("Be ready to say what the choice cost: C++ is slower to write and riskier for memory safety, so the project used RAII, no raw owning pointers, and three sanitizers.");

  // ---------- 7 roadmap
  s = pres.addSlide({ masterName: "CONTENT" });
  addTitle(s, "Twelve phases at a glance");
  const ph = [["0", "Design", 3], ["1", "C++ setup", 3], ["2", "Console prototype", 3], ["3", "HTTP backend", 3], ["4", "Web app", 3], ["5", "Tutor", 3], ["6", "Hindi, voices", 2], ["7", "Photo, speech in", 2], ["8", "Podcast studio", 2], ["9", "Long sessions", 2], ["10", "PWA, mobile", 2], ["11", "Testing", 2]];
  ph.forEach((p, i) => {
    const col = i % 4, row = Math.floor(i / 4);
    const x = 0.5 + col * 2.28, y = 1.4 + row * 1.15;
    const fill = p[2] === 3 ? C.accent3 : C.accent4;
    s.addShape(pres.ShapeType.roundRect, { x, y, w: 2.1, h: 0.98, rectRadius: 0.08, fill: { color: fill }, line: { color: fill }, shadow: shadow(), objectName: "phase " + p[0] });
    s.addText([{ text: "Phase " + p[0], options: { bold: true, fontSize: 13, breakLine: true } }, { text: p[1], options: { fontSize: 15 } }], { x, y, w: 2.1, h: 0.98, color: C.background1, align: "center", valign: "middle", margin: 0.05, isTextBox: true });
  });
  s.addShape(pres.ShapeType.roundRect, { x: 0.5, y: 4.95, w: 0.25, h: 0.2, rectRadius: 0.03, fill: { color: C.accent3 }, line: { color: C.accent3 } });
  s.addText("Complete", { x: 0.85, y: 4.9, w: 1.4, h: 0.3, fontSize: 12, color: C.text1, margin: 0, isTextBox: true });
  s.addShape(pres.ShapeType.roundRect, { x: 2.3, y: 4.95, w: 0.25, h: 0.2, rectRadius: 0.03, fill: { color: C.accent4 }, line: { color: C.accent4 } });
  s.addText("Built and tested; open items need a key, a listener, a phone or a Mac", { x: 2.65, y: 4.9, w: 6.2, h: 0.3, fontSize: 12, color: C.text1, margin: 0, isTextBox: true });
  s.addNotes("Phases 0 to 5 are complete in the review sense. Phases 6 to 11 are built and tested, with acceptance items that need a real model, a human, a device or a platform I did not have.");

  // ---------- 8-19 phases
  const phases = [
    { n: 0, t: "Phase 0: research and design", ic: fa.FaSitemap, built: ["Architecture, project plan, threat model", "Six ADRs: LLM, TTS, STT, OCR, HTTP library, auth", "Licence inventory for every dependency", "Every external service behind an interface"], say: "Decide with sources before writing code. Free-first: a free cloud service for quality, a local engine for privacy, one C++ interface so either can be swapped.", ev: "Review: complete. Decisions traceable to ADRs.", open: "Versions and free tiers change; recheck before relying on them." },
    { n: 1, t: "Phase 1: C++ foundations", ic: fa.FaTools, built: ["Windows 11 toolchain guide and verify script", "CMake presets, vcpkg with a pinned baseline", "Result<T>, ScopeExit (RAII), CancellableJob", "CI on Windows MSVC and Linux GCC"], say: "RAII ties cleanup to scope; std::jthread with stop_token gives clean cancellation. Result<T> makes failure visible because C++20 has no std::expected.", ev: "37 of 37 tests passed on both compilers in CI.", open: "The setup guide has not been run on the owner's own PC." },
    { n: 2, t: "Phase 2: console prototype", ic: fa.FaTerminal, built: ["ILLMProvider with Gemini and OpenAI-compatible adapters", "Fallback chain: Gemini, Groq, local", "Lesson schema, validate, one repair attempt", "Kokoro voices through sherpa-onnx, WAV per segment"], say: "display_text is what you read, spoken_text is what you hear. The validator rejects LaTeX in speech; bad JSON gets one repair, then a clear error, never a crash.", ev: "Malformed-JSON and LaTeX-in-speech tests; sanitizers clean.", open: "No real Gemini run yet; nobody listened to the audio." },
    { n: 3, t: "Phase 3: HTTP backend", ic: fa.FaServer, built: ["Router and gateway: limits, rate limit, error envelope", "SQLite with migrations; content-hashed audio store", "Job pool, cancel, lesson service", "SSE with resume; audio with Range, ETag, 304, 416"], say: "SSE is one-way, plain HTTP, reconnects by itself and resumes by Last-Event-ID. Questions go as ordinary POSTs, so WebSockets were not needed.", ev: "262 tests on Windows and Linux; restart-persistence test.", open: "Live runs with a real model key." },
    { n: 4, t: "Phase 4: web app and player", ic: fa.FaReact, built: ["React 19, strict TypeScript, validated API client", "useLesson hook with a pure reducer", "PlayerController: one audio element, auto-advance", "KaTeX with trust off; bundle leak check"], say: "State is a pure reducer, so it is easy to test. Every API reply is parsed strictly. A build step fails if a key pattern appears in the bundle.", ev: "Unit and Playwright tests; axe scans with zero violations.", open: "Chromium only; browsers forbid autoplay, so the first play is a click." },
    { n: 5, t: "Phase 5: interactive tutor", ic: fa.FaHandPaper, built: ["Tutor state machine as a pure function", "TutorService: one mutex, SQLite, answer jobs", "Stale answers discarded; crash recovery", "Ask button, quick actions, Resume"], say: "apply_event returns the new state plus effects; the service performs them. The browser pauses audio synchronously first, then tells the server.", ev: "Interrupt to silence: 8 to 12 ms measured in Chromium.", open: "Not shown: a real model using the interrupted part in its answer." },
    { n: 6, t: "Phase 6: Hindi and voices", ic: fa.FaLanguage, built: ["Six original voice personas", "Hindi through Kokoro and espeak-ng (separate program)", "Hindi and Hinglish prompt rules and script check", "Language and voice picker with samples"], say: "No voice imitates a real person and no cloning path exists. A test fails if a voice has no licence row. GPL code stays outside our binary.", ev: "Licence test; 388 backend tests.", open: "No real model wrote Hindi; no native speaker has listened." },
    { n: 7, t: "Phase 7: photo and voice input", ic: fa.FaCamera, built: ["Image sanitiser: type by magic bytes, EXIF and GPS removed", "Upload endpoints with caps and random names", "OCR with review flags; photo review screen", "Whisper speech input; recorder; word-error tool"], say: "Uploads are hostile data. The student reviews every uncertain OCR part, so a wrong reading does not silently become a lesson.", ev: "Renamed .exe refused; word error 6.5% on 38 files.", open: "No real OCR run; the speech set is tiny and English only." },
    { n: 8, t: "Phase 8: podcast studio", ic: fa.FaPodcast, built: ["Presenter, expert and student hosts", "Script validator and word-budget engine", "Per-host voices, 400 ms pauses, one episode file", "Web studio: edit script, speaker highlight"], say: "Editing one turn re-voices only that turn. Pace was recalibrated from 180 to 200 words per minute after measuring real episodes.", ev: "Six real-voice episodes; pitch 209, 164, 128 Hz per host.", open: "Scripts were fake; no human compared the voices." },
    { n: 9, t: "Phase 9: long sessions", ic: fa.FaBookOpen, built: ["Planner: outline of 2 to 12 parts", "Writes one part ahead of the listener, with retries", "Progress, bookmarks, library, safe deletion", "Session player and library page"], say: "Staying one part ahead avoids gaps; if the model is slower than playback the player says waiting instead of going silent. Shared audio is deleted only when unused.", ev: "14 gaps: median 22 ms, max 50 ms; reload resumed at 8.67 s.", open: "Tested session was 4.5 minutes; no full 20-minute browser run." },
    { n: 10, t: "Phase 10: PWA, mobile, deployment", ic: fa.FaMobileAlt, built: ["Installable PWA with offline saved lessons", "Capacitor Android and iOS projects", "Opt-in CORS; manifest and bundle checkers", "Dockerfile, nginx and Caddy configs, guide"], say: "The service worker never caches API data, only the app shell and audio the person saved. The iOS origin is capacitor://localhost, which the server had to accept.", ev: "Chromium installability errors: none; offline playback works.", open: "No APK, no iOS build, no container and no proxy was ever run." },
    { n: 11, t: "Phase 11: testing and security", ic: fa.FaShieldAlt, built: ["Edge cases: emoji, mixed script, huge input, dropped streams", "45 injection documents; 3 prompt gaps fixed", "Seeded fuzzing of images, audio, model JSON", "Accessibility pass: 4 gaps fixed"], say: "I could prove prompt structure is not forgeable, not that a real model obeys it. Say that difference out loud.", ev: "562 + 26 backend (ASan, UBSan, TSan), 323 + 57 web.", open: "C++ libraries unscanned; real-model injection run; no v1.0.0 tag." },
  ];
  for (const p of phases) {
    s = pres.addSlide({ masterName: "CONTENT" });
    addTitle(s, p.t);
    card(s, 0.5, 1.3, 4.7, 2.95, C.background2, "built card");
    await circleIcon(s, p.ic, 0.65, 1.42, 0.55, C.accent2, "Phase " + p.n);
    s.addText("What was built", { x: 1.35, y: 1.42, w: 3.7, h: 0.55, fontSize: 18, bold: true, color: C.text1, valign: "middle", margin: 0, isTextBox: true });
    s.addText(bullets(p.built, { gap: 5 }), { x: 0.7, y: 2.05, w: 4.35, h: 2.1, fontSize: 16, color: C.text1, margin: 0, valign: "top", isTextBox: true });
    card(s, 5.4, 1.3, 4.1, 2.95, C.text1, "explain card");
    s.addText("Say it like this", { x: 5.6, y: 1.42, w: 3.7, h: 0.4, fontSize: 18, bold: true, color: C.accent1, margin: 0, isTextBox: true });
    s.addText(p.say, { x: 5.6, y: 1.9, w: 3.7, h: 2.25, fontSize: 16, color: C.background1, margin: 0, valign: "top", isTextBox: true });
    card(s, 0.5, 4.4, 4.45, 0.85, "E3F1EB", "evidence card");
    s.addText([{ text: "Evidence: ", options: { bold: true, color: C.accent3 } }, { text: p.ev, options: { color: C.text1 } }], { x: 0.65, y: 4.42, w: 4.2, h: 0.8, fontSize: 13, margin: 0, valign: "middle", isTextBox: true });
    card(s, 5.05, 4.4, 4.45, 0.85, "FBEBD6", "open card");
    s.addText([{ text: "Not proven: ", options: { bold: true, color: C.accent4 } }, { text: p.open, options: { color: C.text1 } }], { x: 5.2, y: 4.42, w: 4.2, h: 0.8, fontSize: 13, margin: 0, valign: "middle", isTextBox: true });
    s.addNotes(`Phase ${p.n}. Full details: docs/PHASE_${p.n}_REVIEW.md and the task notes in docs/learning/phase-${p.n}-task-*.md (also in the PDF study guide, Part B).`);
  }

  // ---------- 20 chart
  s = pres.addSlide({ masterName: "CONTENT" });
  addTitle(s, "Backend tests grew with the code");
  s.addChart(pres.charts.BAR, [{ name: "Backend tests", labels: ["Ph 1", "Ph 3", "Ph 6", "Ph 7", "Ph 8", "Ph 9", "Ph 11"], values: [37, 262, 388, 438, 501, 550, 588] }], {
    x: 0.5, y: 1.3, w: 6.0, h: 3.7, barDir: "col", chartColors: ["1C7293"], showTitle: true, title: "Unit + integration tests at each phase review", titleFontSize: 13, titleColor: "14213D",
    showValue: true, dataLabelPosition: "outEnd", dataLabelColor: "14213D", dataLabelFontSize: 12, dataLabelFontFace: "+mn-lt",
    catAxisLabelColor: "14213D", valAxisLabelColor: "6B7A8F", catAxisLabelFontSize: 12, valAxisLabelFontSize: 11, catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt",
    valGridLine: { color: "D0D7E0", size: 0.5 }, catGridLine: { style: "none" }, showLegend: false, valAxisMaxVal: 700,
  });
  card(s, 6.8, 1.3, 2.7, 3.7, C.background2, "layers card");
  s.addText("Layers of evidence", { x: 7.0, y: 1.42, w: 2.4, h: 0.4, fontSize: 16, bold: true, color: C.text1, margin: 0, isTextBox: true });
  s.addText(bullets(["Unit tests with fakes", "Integration tests on the real router and SQLite", "ASan, UBSan, TSan builds", "Seeded fuzzing", "Browser end-to-end and axe", "Live runs with real voices"], { gap: 5 }), { x: 7.0, y: 1.9, w: 2.35, h: 3.0, fontSize: 13, color: C.text1, margin: 0, valign: "top", isTextBox: true });
  footnote(s, "Counts as reported in each phase review (Phase 1 had unit tests only).");
  s.addNotes("The numbers are the totals reported in each review: 37, 262, 388 (362 + 26), 438 (412 + 26), 501 (475 + 26), 550 (524 + 26), 588 (562 + 26).");

  // ---------- 21 C++ ideas
  s = pres.addSlide({ masterName: "CONTENT" });
  addTitle(s, "C++ ideas to be ready to explain");
  const cpp = [["RAII", "ScopeExit runs cleanup on every exit path, including early return."], ["Result<T>", "Failure is part of the signature; maps to HTTP errors in one place."], ["jthread + stop_token", "Cooperative cancellation; stale jobs are discarded, not played."], ["string_view lifetime", "A view of a temporary dangles. ASan caught it in my own test."], ["Pure state machine", "apply_event returns effects; the service performs them."], ["Sanitizers", "ASan, UBSan, TSan: memory errors, undefined behaviour, data races."]];
  cpp.forEach((c, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = 0.5 + col * 3.05, y = 1.4 + row * 1.9;
    card(s, x, y, 2.9, 1.75, C.background2, c[0]);
    s.addText(c[0], { x: x + 0.15, y: y + 0.12, w: 2.6, h: 0.4, fontSize: 16, bold: true, color: C.accent2, margin: 0, isTextBox: true });
    s.addText(c[1], { x: x + 0.15, y: y + 0.55, w: 2.6, h: 1.1, fontSize: 14, color: C.text1, margin: 0, valign: "top", isTextBox: true });
  });
  s.addNotes("For each: one sentence on what it is, one on where it is used in PodClass. The string_view story is the best interview anecdote.");

  // ---------- 22 security
  s = pres.addSlide({ masterName: "CONTENT" });
  addTitle(s, "Security in layers");
  card(s, 0.5, 1.3, 4.7, 3.7, C.background2, "layers");
  s.addText("Defences", { x: 0.7, y: 1.4, w: 4.3, h: 0.4, fontSize: 18, bold: true, color: C.text1, margin: 0, isTextBox: true });
  s.addText(bullets(["API keys only in backend environment; bundle and APK checks", "Student text wrapped as data; every prompt tag neutralised", "Output must match a schema; the model has no tools", "Uploads: magic bytes, size caps, EXIF and GPS removed", "CORS opt-in list; never *, never credentials", "Original voices only; licence enforced by a test"], { gap: 5 }), { x: 0.7, y: 1.85, w: 4.35, h: 3.1, fontSize: 13, color: C.text1, margin: 0, valign: "top", isTextBox: true });
  card(s, 5.4, 1.3, 4.1, 1.75, "E3F1EB", "proven");
  s.addText([{ text: "Proven\n", options: { bold: true, color: C.accent3, fontSize: 16 } }, { text: "No hostile text can create or close a data block in 7 prompt builders (45 documents). 300,000 fuzz rounds without a crash.", options: { color: C.text1, fontSize: 13 } }], { x: 5.55, y: 1.35, w: 3.8, h: 1.65, margin: 0, valign: "middle", isTextBox: true });
  card(s, 5.4, 3.2, 4.1, 1.8, "FBEBD6", "not proven");
  s.addText([{ text: "Not proven or missing\n", options: { bold: true, color: C.accent4, fontSize: 16 } }, { text: "A real model resisting injection. User accounts do not exist. C++ libraries were not scanned for known flaws.", options: { color: C.text1, fontSize: 13 } }], { x: 5.55, y: 3.25, w: 3.8, h: 1.7, margin: 0, valign: "middle", isTextBox: true });
  s.addNotes("Three real gaps found by the corpus: closing tags disguised with spaces, zero-width or full-width characters; notes that could open our other blocks; repair prompts that pasted the model's previous answer unfiltered.");

  // ---------- 23 bugs
  s = pres.addSlide({ masterName: "CONTENT" });
  addTitle(s, "Bugs that real runs found");
  s.addTable([
    [hdr("Bug"), hdr("How it was found"), hdr("Fix")],
    [cell("Bookmark create rejected by the web app"), cell("Real server plus browser"), cell("Reply now includes created_at")],
    [cell("Continue overwrote the saved place with 0:00"), cell("Real-browser session run"), cell("Save only when playing or paused")],
    [cell("Offline cache missed every lookup"), cell("Offline test in Chromium"), cell("ignoreVary for Vary: Origin")],
    [cell("iOS origin capacitor://localhost refused"), cell("Reading my own validator"), cell("Server accepts that scheme")],
    [cell("Disguised closing tags escaped the wrapper"), cell("45-document corpus"), cell("Tag scanner sees through disguises")],
    [cell("Control borders 1.3:1 contrast"), cell("Contrast arithmetic; axe missed it"), cell("New border token, 4.1:1 or more")],
  ], { x: 0.5, y: 1.35, w: 9.0, colW: [3.6, 2.7, 2.7], rowH: 0.55, border: { type: "solid", color: "D0D7E0", pt: 0.75 }, valign: "middle", fill: { color: C.background1 } });
  footnote(s, "Lesson: tests of what you built are not proof of what users will see. Real runs found what unit tests missed.");
  s.addNotes("Each bug now has a regression test.");

  // ---------- 24 unproven
  s = pres.addSlide({ masterName: "CONTENT" });
  addTitle(s, "What is still unproven");
  const cols = [["Needs a person or device", C.accent4, ["Gemini key: real lesson, Hindi and OCR quality; injection behaviour", "A phone: build and run the Android APK", "A Mac: the iOS build", "A listener: voice quality; a Hindi speaker"]], ["Not built", C.accent5, ["User accounts and per-user data", "iOS audio session for background play", "Offline lessons inside the phone apps", "Sync between devices"]], ["Not checked", C.accent6, ["C++ dependency vulnerabilities", "Container, proxy and SSE through it", "Screen reader and real users", "Safari, Firefox, Windows full run"]]];
  cols.forEach((c, i) => {
    const x = 0.5 + i * 3.05;
    card(s, x, 1.3, 2.9, 3.7, C.background2, c[0]);
    s.addShape(pres.ShapeType.roundRect, { x: x + 0.15, y: 1.42, w: 2.6, h: 0.5, rectRadius: 0.06, fill: { color: c[1] }, line: { color: c[1] }, objectName: "head " + c[0] });
    s.addText(c[0], { x: x + 0.15, y: 1.42, w: 2.6, h: 0.5, fontSize: 14, bold: true, color: C.background1, align: "center", valign: "middle", margin: 0, isTextBox: true });
    s.addText(bullets(c[2], { gap: 6 }), { x: x + 0.2, y: 2.05, w: 2.55, h: 2.9, fontSize: 13, color: C.text1, margin: 0, valign: "top", isTextBox: true });
  });
  s.addNotes("This is why v1.0.0 was not tagged. The README has the same list under Known limitations.");

  // ---------- 25 honesty
  s = pres.addSlide({ masterName: "CONTENT" });
  addTitle(s, "Talking about it honestly");
  const pr = [["Say what you measured", "Interrupt to silence took 8 to 12 ms, in Chromium, on loopback."], ["Say how", "Fake model, real voices, Linux, sanitizer builds."], ["Say what you did not", "No phone, no live model, no listener. Then say what you would do next."], ["Show the bug stories", "They prove you ran the system, not only the tests."]];
  for (let i = 0; i < pr.length; i++) {
    const y = 1.35 + i * 0.92;
    s.addShape(pres.ShapeType.ellipse, { x: 0.5, y: y + 0.05, w: 0.6, h: 0.6, fill: { color: C.accent1 }, line: { color: C.accent1 }, objectName: "n" + (i + 1) });
    s.addText(String(i + 1), { x: 0.5, y: y + 0.05, w: 0.6, h: 0.6, fontSize: 20, bold: true, color: C.text1, align: "center", valign: "middle", margin: 0, isTextBox: true });
    s.addText(pr[i][0], { x: 1.35, y, w: 7.9, h: 0.35, fontSize: 18, bold: true, color: C.text1, margin: 0, isTextBox: true });
    s.addText(pr[i][1], { x: 1.35, y: y + 0.36, w: 7.9, h: 0.4, fontSize: 14, color: C.text2, margin: 0, isTextBox: true });
  }
  s.addNotes("A criterion marked partly is an accurate status, not a failure. A project that says done without evidence is harder to trust.");

  // ---------- 26-27 questions
  const qs = [
    ["Why SSE and not WebSockets?", "One-way, plain HTTP, auto-reconnect, Last-Event-ID resume."],
    ["How do you handle bad model output?", "Schema, one repair prompt naming the problems, then a clear error."],
    ["How fast is interruption?", "Pure state machine; pause first; 8 to 12 ms measured."],
    ["How do long sessions avoid gaps?", "Write one part ahead; show waiting; median gap 22 ms."],
    ["Where are the API keys?", "Backend environment only; bundle, APK and history scans."],
    ["What about prompt injection?", "Data wrapping, schema, no tools; structure proven, behaviour not."],
    ["Why C++, and what did it cost?", "Brief required it; mitigated with RAII and three sanitizers."],
    ["Tell me about a bug.", "string_view on a temporary; ASan reported heap-use-after-free."],
    ["Why no v1.0.0 tag?", "No accounts, phone app, live-model or container evidence yet."],
    ["What next?", "Accounts, live-model evaluation, run the APK, scan C++ libraries."],
  ];
  for (let part = 0; part < 2; part++) {
    s = pres.addSlide({ masterName: "CONTENT" });
    addTitle(s, `Questions to expect (${part + 1} of 2)`);
    qs.slice(part * 5, part * 5 + 5).forEach((q, i) => {
      const y = 1.3 + i * 0.74;
      card(s, 0.5, y, 9.0, 0.64, C.background2, "q" + i);
      s.addText(q[0], { x: 0.7, y, w: 3.6, h: 0.64, fontSize: 14, bold: true, color: C.text1, valign: "middle", margin: 0, isTextBox: true });
      s.addText(q[1], { x: 4.4, y, w: 5.0, h: 0.64, fontSize: 13, color: C.text2, valign: "middle", margin: 0, isTextBox: true });
    });
    s.addNotes("Full model answers for 31 questions are in Part A.4 of the PDF study guide.");
  }

  // ---------- 28 closing
  s = pres.addSlide({ masterName: "DARK" });
  await circleIcon(s, fa.FaBook, 0.6, 0.8, 0.9, C.accent1, "Book");
  s.addText("Study pack", { x: 0.6, y: 1.8, w: 8.8, h: 0.8, fontFace: THEME.headFontFace, fontSize: 40, bold: true, color: C.background1, margin: 0, isTextBox: true });
  s.addText(bullets(["PDF study guide: 31 model answers, every phase review and all 74 task notes with their interview questions", "Repository: docs/learning, docs/PHASE_*_REVIEW.md, docs/testing", "Next: your Windows Android run, a Gemini key for live evaluation, accounts before any hosted use"], { gap: 8 }), { x: 0.6, y: 2.75, w: 8.6, h: 2.2, fontSize: 16, color: C.background2, margin: 0, valign: "top", isTextBox: true });

  await pres.writeFile({ fileName: path.join(__dirname, "PodClass-Interview-Deck.pptx") });
  await applyTheme(path.join(__dirname, "PodClass-Interview-Deck.pptx"), THEME);
  console.log("deck written");
})().catch((e) => { console.error(e); process.exit(1); });
