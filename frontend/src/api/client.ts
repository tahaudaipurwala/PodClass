import type {
  ImageInfo,
  OcrBlock,
  OcrKind,
  OcrResult,
  CreateLessonRequest,
  CreatedLesson,
  SpeechInput,
  Transcript,
  Language,
  Lesson,
  LessonError,
  LessonStatus,
  LessonSummary,
  Segment,
  TutorAnswer,
  TutorPosition,
  TutorSnapshot,
  TutorStateName,
  AnswerStyle,
  VoiceInfo,
  VoiceList,
  LanguageInfo,
  VoicePreview,
  HostRole,
  Podcast,
  PodcastAudio,
  PodcastScriptInput,
  PodcastStatus,
  PodcastSummary,
  PodcastTurn,
  PodcastVoices,
  RenderStatus,
  CreatePodcastRequest,
  Bookmark,
  CreateSessionRequest,
  ItemKind,
  LibraryItem,
  LibraryQuery,
  ListenPosition,
  Progress,
  Session,
  SessionPart,
  SessionPartStatus,
  SessionStatus,
  ServerStatus,
  CallRecord, UsageRow, ConnectionInfo, ConnectionInput, OwnVoice, OwnVoicesState, OwnVoiceInput, VivaExam, SocraticTurn, SocraticReply, LiveCharacter, LiveTurnInput, LiveReply, LiveVoice, Quiz, SharedLesson, ConceptMap, ClaimCheck, ClaimVerdict, DiagnoseStep, LlmTestResult,
  AgentSnapshot,
  ReviewCard,
  ReviewGrade,
  MasterySummary,
  AuthState,
} from "./types";
import { HOST_ROLES } from "./types";

/** A static host (for example the Netlify demo site) answers /api with a plain 404 page: there is no PodClass server behind it. */
export const NO_SERVER_MESSAGE =
  "This website is not connected to a PodClass server yet, so accounts and lessons cannot be made here. The project page on GitHub explains how to run the full app.";

/** Every failure of the API layer: HTTP errors (status > 0), network and shape errors (status 0). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryable: boolean,
    readonly requestId: string | null = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const AUDIO_PATH = /^\/api\/v1\/(?:audio\/[0-9a-f]{64}\.wav|shared\/shr_[0-9a-f]{32}\/audio\/\d{1,4})$/;
const STATUSES: readonly string[] = ["generating", "completed", "failed", "cancelled"];
const PODCAST_ID = /^pod_[0-9a-f]{16}$/;
const SESSION_ID = /^ses_[0-9a-f]{16}$/;
const BOOKMARK_ID = /^bm_[0-9a-f]{16}$/;
const LESSON_ID_RE = /^lsn_[0-9a-f]{16}$/;
const SESSION_STATUSES: readonly string[] = ["planning", "running", "completed", "failed", "cancelled"];
const PART_STATUSES: readonly string[] = ["pending", "generating", "ready", "failed"];
const KINDS: readonly string[] = ["lesson", "podcast", "session"];
const PODCAST_STATUSES: readonly string[] = ["generating", "ready", "failed", "cancelled"];
const RENDER_STATUSES: readonly string[] = ["none", "rendering", "done", "failed", "cancelled"];

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function bad(what: string): never {
  throw new ApiError(0, "bad_response", `the server sent an unexpected ${what}`, false);
}

export function parseSegment(value: unknown): Segment {
  if (!isObject(value)) bad("segment");
  const { index, kind, display_text, spoken_text, audio_url, duration_ms } = value;
  if (
    typeof index !== "number" ||
    typeof kind !== "string" ||
    typeof display_text !== "string" ||
    typeof spoken_text !== "string" ||
    !(typeof audio_url === "string" || audio_url === null) ||
    typeof duration_ms !== "number"
  ) {
    bad("segment");
  }
  const g = value["grounding"];
  return { index, kind, display_text, spoken_text, audio_url, duration_ms, grounding: typeof g === "number" && g >= 0 && g <= 1 ? g : null };
}

function parseStatus(value: unknown): LessonStatus {
  if (typeof value !== "string" || !STATUSES.includes(value)) bad("lesson status");
  return value as LessonStatus;
}

function parseLessonError(value: unknown): LessonError | null {
  if (value === null || value === undefined) return null;
  if (!isObject(value) || typeof value["code"] !== "string" || typeof value["message"] !== "string") {
    bad("lesson error");
  }
  return { code: value["code"], message: value["message"] };
}

export function parseSpeechInput(value: unknown): SpeechInput {
  if (!isObject(value) || typeof value["available"] !== "boolean" || !Array.isArray(value["languages"])) bad("speech input");
  return { available: value["available"], languages: value["languages"].filter((l): l is string => typeof l === "string") };
}

export function parseTranscript(value: unknown): Transcript {
  if (!isObject(value) || typeof value["text"] !== "string" || typeof value["language"] !== "string") bad("transcript");
  const ms = value["duration_ms"];
  return { text: value["text"], language: value["language"], duration_ms: typeof ms === "number" ? ms : 0 };
}

const IMAGE_ID = /^img_[0-9a-f]{16}$/;
const OCR_KINDS: readonly string[] = ["text", "heading", "math", "code", "list"];

export function parseImageInfo(value: unknown): ImageInfo {
  if (
    !isObject(value) ||
    typeof value["id"] !== "string" ||
    !IMAGE_ID.test(value["id"]) ||
    typeof value["width"] !== "number" ||
    typeof value["height"] !== "number"
  ) {
    bad("image upload");
  }
  const o = value["exif_orientation"];
  return {
    id: value["id"],
    width: value["width"],
    height: value["height"],
    exif_orientation: typeof o === "number" && Number.isInteger(o) && o >= 1 && o <= 8 ? o : 1,
  };
}

export function parseOcr(value: unknown): OcrResult {
  if (
    !isObject(value) ||
    typeof value["image"] !== "string" ||
    typeof value["engine"] !== "string" ||
    !Array.isArray(value["blocks"])
  ) {
    bad("text reading");
  }
  const blocks: OcrBlock[] = value["blocks"].map((b: unknown) => {
    if (!isObject(b) || typeof b["text"] !== "string" || typeof b["kind"] !== "string") bad("text block");
    const kind = (OCR_KINDS.includes(b["kind"]) ? b["kind"] : "text") as OcrKind;
    const c = b["confidence"];
    // Anything unflagged by the server stays unflagged; a missing confidence is shown as unknown (0), never as high.
    return {
      kind,
      text: b["text"],
      confidence: typeof c === "number" && c >= 0 && c <= 1 ? c : 0,
      needs_review: b["needs_review"] === true || kind === "math" || typeof b["needs_review"] !== "boolean",
    };
  });
  return {
    image: value["image"],
    engine: value["engine"],
    needs_review_count: blocks.filter((b) => b.needs_review).length,
    blocks,
  };
}

/** The server answered "no such endpoint": it is an older build than this page. */
export const OUTDATED_SERVER_MESSAGE =
  "This page is newer than the PodClass server that is running: the server does not have this feature yet. " +
  "Stop the server, then start it with  .\\scripts\\run-dev.ps1  (it rebuilds the server first).";

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : [];
}

export function parseQuiz(value: unknown): Quiz {
  const o = isObject(value) ? value : {};
  const questions = Array.isArray(o["questions"]) ? o["questions"] : [];
  return {
    id: typeof o["id"] === "string" ? o["id"] : "",
    lessonId: typeof o["lesson_id"] === "string" ? o["lesson_id"] : "",
    title: typeof o["title"] === "string" ? o["title"] : "",
    questions: questions.map((q, i) => {
      const r = isObject(q) ? q : {};
      return {
        index: typeof r["index"] === "number" ? r["index"] : i,
        question: typeof r["question"] === "string" ? r["question"] : "",
        topic: typeof r["topic"] === "string" ? r["topic"] : "",
        options: stringList(r["options"]),
        answered: r["answered"] === true,
        choice: typeof r["choice"] === "number" ? r["choice"] : -1,
        correct: typeof r["correct"] === "number" ? r["correct"] : -1,
        right: r["right"] === true,
        explanation: typeof r["explanation"] === "string" ? r["explanation"] : "",
      };
    }),
    score: typeof o["score"] === "number" ? o["score"] : 0,
    answered: typeof o["answered"] === "number" ? o["answered"] : 0,
    finished: o["finished"] === true,
  };
}

export function parseViva(value: unknown): VivaExam {
  const o = isObject(value) ? value : {};
  const questions = Array.isArray(o["questions"]) ? o["questions"] : [];
  return {
    id: typeof o["id"] === "string" ? o["id"] : "",
    lessonId: typeof o["lesson_id"] === "string" ? o["lesson_id"] : "",
    title: typeof o["title"] === "string" ? o["title"] : "",
    questions: questions.map((q, i) => {
      const r = isObject(q) ? q : {};
      return {
        index: typeof r["index"] === "number" ? r["index"] : i,
        question: typeof r["question"] === "string" ? r["question"] : "",
        answered: r["answered"] === true,
        score: typeof r["score"] === "number" ? r["score"] : null,
        answer: typeof r["answer"] === "string" ? r["answer"] : "",
        feedback: typeof r["feedback"] === "string" ? r["feedback"] : "",
        covered: stringList(r["covered"]),
        missed: stringList(r["missed"]),
        keyPoints: stringList(r["key_points"]),
      };
    }),
    total: typeof o["total"] === "number" ? o["total"] : 0,
    maximum: typeof o["maximum"] === "number" ? o["maximum"] : 0,
    answered: typeof o["answered"] === "number" ? o["answered"] : 0,
    finished: o["finished"] === true,
  };
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function parseOwnVoice(value: unknown): OwnVoice {
  const o = isObject(value) ? value : {};
  return {
    id: typeof o["id"] === "string" ? o["id"] : "",
    name: typeof o["name"] === "string" ? o["name"] : "",
    language: typeof o["language"] === "string" ? o["language"] : "en",
    createdAt: typeof o["created_at"] === "number" ? o["created_at"] : 0,
    sampleMs: typeof o["sample_ms"] === "number" ? o["sample_ms"] : 0,
  };
}

export function parseOwnVoices(value: unknown): OwnVoicesState {
  const o = isObject(value) ? value : {};
  return {
    addonReady: o["addon_ready"] === true,
    addonLanguages: Array.isArray(o["addon_languages"]) ? o["addon_languages"].filter((x): x is string => typeof x === "string") : [],
    voices: Array.isArray(o["voices"]) ? o["voices"].map(parseOwnVoice) : [],
    maxPerPerson: typeof o["max_per_person"] === "number" ? o["max_per_person"] : 5,
  };
}

function connectionBody(input: ConnectionInput) {
  return { kind: input.kind, base_url: input.baseUrl, model: input.model, api_key: input.apiKey };
}

export function parseConnection(value: unknown): ConnectionInfo {
  const o = isObject(value) ? value : {};
  const str = (k: string) => (typeof o[k] === "string" ? (o[k] as string) : "");
  return {
    configured: o["configured"] === true,
    kind: o["kind"] === "gemini" ? "gemini" : "openai",
    baseUrl: str("base_url"),
    model: str("model"),
    keySet: o["key_set"] === true,
    canEdit: o["can_edit"] === true,
    active: str("active"),
  };
}

export function parseVoices(value: unknown): VoiceList {
  if (!isObject(value) || !Array.isArray(value["voices"]) || !isObject(value["default_voice"])) bad("voice list");
  const voices: VoiceInfo[] = value["voices"].map((v: unknown) => {
    if (
      !isObject(v) ||
      typeof v["id"] !== "string" ||
      typeof v["name"] !== "string" ||
      typeof v["language"] !== "string" ||
      typeof v["description"] !== "string" ||
      typeof v["available"] !== "boolean"
    ) {
      bad("voice");
    }
    return { id: v["id"], name: v["name"], language: v["language"], description: v["description"], available: v["available"] };
  });
  const defaults: Record<string, string> = {};
  for (const [language, id] of Object.entries(value["default_voice"])) {
    if (typeof id === "string") defaults[language] = id;
  }
  return { voices, default_voice: defaults };
}

export function parseLanguages(value: unknown): LanguageInfo[] {
  if (!isObject(value) || !Array.isArray(value["languages"])) bad("language list");
  return value["languages"].map((l: unknown) => {
    if (
      !isObject(l) ||
      typeof l["code"] !== "string" ||
      typeof l["name"] !== "string" ||
      typeof l["native_name"] !== "string" ||
      typeof l["region"] !== "string" ||
      typeof l["speech"] !== "boolean"
    ) {
      bad("language");
    }
    return {
      code: l["code"],
      name: l["name"],
      native_name: l["native_name"],
      region: l["region"],
      rtl: l["rtl"] === true,
      speech: l["speech"],
      has_voice_pack: l["has_voice_pack"] === true,
      note: typeof l["note"] === "string" ? l["note"] : "",
    };
  });
}

export function parseVoicePreview(value: unknown): VoicePreview {
  if (
    !isObject(value) ||
    typeof value["voice"] !== "string" ||
    typeof value["audio_url"] !== "string" ||
    typeof value["duration_ms"] !== "number"
  ) {
    bad("voice preview");
  }
  return { voice: value["voice"], audio_url: value["audio_url"], duration_ms: value["duration_ms"] };
}

export function parseLesson(value: unknown): Lesson {
  if (!isObject(value)) bad("lesson");
  const { id, title, language, level, created_at, updated_at, segments } = value;
  if (
    typeof id !== "string" ||
    typeof title !== "string" ||
    typeof language !== "string" ||
    typeof level !== "string" ||
    typeof created_at !== "number" ||
    typeof updated_at !== "number" ||
    !Array.isArray(segments)
  ) {
    bad("lesson");
  }
  return {
    id,
    status: parseStatus(value["status"]),
    title,
    language,
    level,
    voice: typeof value["voice"] === "string" ? value["voice"] : "", // older servers have none
    error: parseLessonError(value["error"]),
    audio_note: typeof value["audio_note"] === "string" ? value["audio_note"] : null,
    stage: typeof value["stage"] === "string" ? value["stage"] : null,
    created_at,
    updated_at,
    segments: segments.map(parseSegment),
  };
}

function parseSummary(value: unknown): LessonSummary {
  if (!isObject(value)) bad("lesson summary");
  const { id, title, language, level, created_at, segment_count } = value;
  if (
    typeof id !== "string" ||
    typeof title !== "string" ||
    typeof language !== "string" ||
    typeof level !== "string" ||
    typeof created_at !== "number" ||
    typeof segment_count !== "number"
  ) {
    bad("lesson summary");
  }
  return { id, status: parseStatus(value["status"]), title, language, level, created_at, segment_count };
}

const TUTOR_STATES: readonly string[] = [
  "idle", "generating", "playing", "buffering", "interrupted", "answering", "answer_playing", "completed", "failed",
];
const ANSWER_STATUSES: readonly string[] = ["pending", "ready", "failed", "cancelled"];

function parsePosition(value: unknown): TutorPosition | null {
  if (value === null || value === undefined) return null;
  if (!isObject(value) || typeof value["segment_index"] !== "number" || typeof value["offset_ms"] !== "number") {
    bad("tutor position");
  }
  return { segment_index: value["segment_index"], offset_ms: value["offset_ms"] };
}

function parseAnswer(value: unknown): TutorAnswer {
  if (!isObject(value)) bad("answer");
  const { id, question, style, status, display_text, spoken_text, audio_url, duration_ms, error } = value;
  if (
    typeof id !== "number" ||
    typeof question !== "string" ||
    typeof style !== "string" ||
    typeof status !== "string" ||
    !ANSWER_STATUSES.includes(status) ||
    typeof display_text !== "string" ||
    typeof spoken_text !== "string" ||
    !(typeof audio_url === "string" || audio_url === null) ||
    typeof duration_ms !== "number" ||
    !(typeof error === "string" || error === null)
  ) {
    bad("answer");
  }
  return {
    id, question, style, status: status as TutorAnswer["status"], about: parsePosition(value["about"]),
    display_text, spoken_text, audio_url, duration_ms, error,
  };
}

export function parseTutor(value: unknown): TutorSnapshot {
  if (!isObject(value)) bad("tutor state");
  const { state, current_segment, segments_ready, generation_finished, generation_failed, active_answer, answers } = value;
  if (
    typeof state !== "string" ||
    !TUTOR_STATES.includes(state) ||
    typeof current_segment !== "number" ||
    typeof segments_ready !== "number" ||
    typeof generation_finished !== "boolean" ||
    typeof generation_failed !== "boolean" ||
    !(typeof active_answer === "number" || active_answer === null) ||
    !Array.isArray(answers)
  ) {
    bad("tutor state");
  }
  return {
    state: state as TutorStateName,
    current_segment,
    segments_ready,
    generation_finished,
    generation_failed,
    resume_point: parsePosition(value["resume_point"]),
    active_answer,
    answers: answers.map(parseAnswer),
    resume_at: parsePosition(value["resume_at"]),
  };
}


function parseRole(value: unknown): HostRole {
  if (typeof value !== "string" || !(HOST_ROLES as readonly string[]).includes(value)) bad("host");
  return value as HostRole;
}

function parsePodcastTurn(value: unknown): PodcastTurn {
  if (!isObject(value)) bad("podcast turn");
  const { index, text, audio_url, duration_ms } = value;
  if (
    typeof index !== "number" ||
    typeof text !== "string" ||
    !(typeof audio_url === "string" || audio_url === null) ||
    !(typeof duration_ms === "number" || duration_ms === null)
  ) {
    bad("podcast turn");
  }
  return { index, speaker: parseRole(value["speaker"]), text, audio_url, duration_ms };
}

function parsePodcastAudio(value: unknown): PodcastAudio {
  if (!isObject(value)) bad("podcast audio");
  const { status, url, duration_ms } = value;
  if (
    typeof status !== "string" ||
    !RENDER_STATUSES.includes(status) ||
    !(typeof url === "string" || url === null) ||
    !(typeof duration_ms === "number" || duration_ms === null)
  ) {
    bad("podcast audio");
  }
  return { status: status as RenderStatus, url, duration_ms, error: parseLessonError(value["error"]) };
}

function parsePodcastVoices(value: unknown): PodcastVoices {
  if (!isObject(value)) bad("podcast voices");
  const voices: PodcastVoices = {};
  for (const role of HOST_ROLES) {
    const id = value[role];
    if (id === undefined) continue;
    if (typeof id !== "string") bad("podcast voices");
    voices[role] = id;
  }
  return voices;
}

function parsePodcastStatus(value: unknown): PodcastStatus {
  if (typeof value !== "string" || !PODCAST_STATUSES.includes(value)) bad("podcast status");
  return value as PodcastStatus;
}

function parseHosts(value: unknown): 2 | 3 {
  if (value !== 2 && value !== 3) bad("host count");
  return value;
}

export function parsePodcast(value: unknown): Podcast {
  if (!isObject(value)) bad("podcast");
  const { id, title, language, minutes, word_count, created_at, updated_at, turns } = value;
  if (
    typeof id !== "string" ||
    typeof title !== "string" ||
    typeof language !== "string" ||
    typeof minutes !== "number" ||
    typeof word_count !== "number" ||
    typeof created_at !== "number" ||
    typeof updated_at !== "number" ||
    !Array.isArray(turns)
  ) {
    bad("podcast");
  }
  return {
    id,
    status: parsePodcastStatus(value["status"]),
    title,
    language,
    hosts: parseHosts(value["hosts"]),
    minutes,
    voices: parsePodcastVoices(value["voices"]),
    turns: turns.map(parsePodcastTurn),
    audio: parsePodcastAudio(value["audio"]),
    word_count,
    error: parseLessonError(value["error"]),
    created_at,
    updated_at,
  };
}

function parsePodcastSummary(value: unknown): PodcastSummary {
  if (!isObject(value)) bad("podcast list entry");
  const { id, title, language, minutes, turn_count, created_at } = value;
  if (
    typeof id !== "string" ||
    typeof title !== "string" ||
    typeof language !== "string" ||
    typeof minutes !== "number" ||
    typeof turn_count !== "number" ||
    typeof created_at !== "number"
  ) {
    bad("podcast list entry");
  }
  return { id, status: parsePodcastStatus(value["status"]), title, language, hosts: parseHosts(value["hosts"]), minutes, turn_count, created_at };
}

const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

function parseSessionPart(value: unknown): SessionPart {
  if (!isObject(value)) bad("session part");
  const { index, title, focus, minutes, status, lesson_id } = value;
  if (
    !isInt(index) ||
    typeof title !== "string" ||
    typeof focus !== "string" ||
    typeof minutes !== "number" ||
    typeof status !== "string" ||
    !PART_STATUSES.includes(status) ||
    !(lesson_id === null || (typeof lesson_id === "string" && LESSON_ID_RE.test(lesson_id)))
  ) {
    bad("session part");
  }
  return { index, title, focus, minutes, status: status as SessionPartStatus, lesson_id };
}

export function parseSession(value: unknown): Session {
  if (!isObject(value)) bad("session");
  const { id, status, title, language, level, voice, minutes, planned_minutes, playing_part, parts, created_at, updated_at } = value;
  if (
    typeof id !== "string" ||
    !SESSION_ID.test(id) ||
    typeof status !== "string" ||
    !SESSION_STATUSES.includes(status) ||
    typeof title !== "string" ||
    typeof language !== "string" ||
    typeof level !== "string" ||
    typeof voice !== "string" ||
    typeof minutes !== "number" ||
    typeof planned_minutes !== "number" ||
    !isInt(playing_part) ||
    !Array.isArray(parts) ||
    typeof created_at !== "number" ||
    typeof updated_at !== "number"
  ) {
    bad("session");
  }
  return {
    id,
    status: status as SessionStatus,
    title,
    language,
    level,
    voice,
    minutes,
    planned_minutes,
    playing_part,
    parts: parts.map(parseSessionPart),
    error: parseLessonError(value["error"]),
    created_at,
    updated_at,
  };
}

function parseListenPosition(value: Record<string, unknown>, what: string): ListenPosition {
  const { part, segment, offset_ms } = value;
  if (!isInt(part) || !isInt(segment) || !isInt(offset_ms)) bad(what);
  return { part, segment, offset_ms };
}

export function parseProgress(value: unknown): Progress | null {
  if (value === null || value === undefined) return null;
  if (!isObject(value) || typeof value["completed"] !== "boolean" || typeof value["updated_at"] !== "number") bad("progress");
  return { ...parseListenPosition(value, "progress"), completed: value["completed"], updated_at: value["updated_at"] };
}

export function parseBookmark(value: unknown): Bookmark {
  if (!isObject(value)) bad("bookmark");
  const { id, kind, item_id, note, created_at } = value;
  if (
    typeof id !== "string" ||
    !BOOKMARK_ID.test(id) ||
    typeof kind !== "string" ||
    !KINDS.includes(kind) ||
    typeof item_id !== "string" ||
    typeof note !== "string" ||
    typeof created_at !== "number"
  ) {
    bad("bookmark");
  }
  return { ...parseListenPosition(value, "bookmark"), id, kind: kind as ItemKind, item_id, note, created_at };
}

export function parseLibraryItem(value: unknown): LibraryItem {
  if (!isObject(value)) bad("library item");
  const { kind, id, title, language, status, created_at, duration_ms, parts, bookmarks } = value;
  if (
    typeof kind !== "string" ||
    !KINDS.includes(kind) ||
    typeof id !== "string" ||
    typeof title !== "string" ||
    typeof language !== "string" ||
    typeof status !== "string" ||
    typeof created_at !== "number" ||
    typeof duration_ms !== "number" ||
    !isInt(parts) ||
    !isInt(bookmarks)
  ) {
    bad("library item");
  }
  return { kind: kind as ItemKind, id, title, language, status, created_at, duration_ms, parts, bookmarks, progress: parseProgress(value["progress"]) };
}

export interface ApiClientOptions {
  /** "" (default) = same origin; Vite proxies /api in development. */
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

function parseServerStatus(raw: unknown): ServerStatus {
  const o = isObject(raw) ? raw : {};
  const llm = isObject(o["llm"]) ? o["llm"] : {};
  const speech = isObject(o["speech"]) ? o["speech"] : {};
  const listening = isObject(o["listening"]) ? o["listening"] : {};
  return {
    llm: {
      providers: Array.isArray(llm["providers"]) ? llm["providers"].filter((p): p is string => typeof p === "string") : [],
      geminiModel: typeof llm["gemini_model"] === "string" ? llm["gemini_model"] : "",
      geminiKeySet: llm["gemini_key_set"] === true,
      geminiKeyKind: typeof llm["gemini_key_kind"] === "string" ? llm["gemini_key_kind"] : "",
      geminiKeyLength: typeof llm["gemini_key_length"] === "number" ? llm["gemini_key_length"] : 0,
      groqKeySet: llm["groq_key_set"] === true,
      timeoutSeconds: typeof llm["timeout_seconds"] === "number" ? llm["timeout_seconds"] : 0,
      health: Array.isArray(llm["health"])
        ? llm["health"].filter(isObject).map((h) => ({
            name: typeof h["name"] === "string" ? h["name"] : "?",
            ready: h["ready"] !== false,
            cooldownSeconds: typeof h["cooldown_seconds"] === "number" ? h["cooldown_seconds"] : 0,
            lastError: typeof h["last_error"] === "string" ? h["last_error"] : "",
          }))
        : [],
    },
    speech: { on: speech["on"] === true, hindi: speech["hindi"] === true, languages: codes(speech["languages"]), cloud: speech["cloud"] === true },
    listening: { on: listening["on"] === true, hindi: listening["hindi"] === true, languages: codes(listening["languages"]) },
    photoReading: o["photo_reading"] === true,
  };
}

function codes(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((c): c is string => typeof c === "string" && /^[a-z]{2,8}(-[a-z]{2,8})?$/.test(c)).slice(0, 100) : [];
}

function parseLlmTest(raw: unknown): LlmTestResult {
  const o = isObject(raw) ? raw : {};
  return {
    ok: o["ok"] === true,
    ms: typeof o["ms"] === "number" ? o["ms"] : 0,
    model: typeof o["model"] === "string" ? o["model"] : null,
    error: typeof o["error"] === "string" ? o["error"] : null,
  };
}

const AGENT_ID = /^agt_[0-9a-f]{16}$/;
const AGENT_KINDS = ["user", "assistant", "tool_call", "tool_result", "approval_request", "approval_decision"] as const;

function parseAgentSnapshot(raw: unknown): AgentSnapshot {
  const o = isObject(raw) ? raw : {};
  const events = (Array.isArray(o["events"]) ? o["events"] : []).flatMap((e: unknown) => {
    if (!isObject(e) || typeof e["text"] !== "string") return [];
    const kind = AGENT_KINDS.find((k) => k === e["kind"]);
    return kind === undefined ? [] : [{ kind, text: e["text"] }];
  });
  const p = isObject(o["pending"]) && typeof o["pending"]["text"] === "string" ? o["pending"] : null;
  return {
    id: typeof o["id"] === "string" ? o["id"] : "",
    state: o["state"] === "awaiting_approval" ? "awaiting_approval" : "idle",
    events,
    pending: p === null ? null : { kind: "approval_request", text: String(p["text"]) },
  };
}

const REVIEW_CARD_ID = /^cpt_[0-9a-f]{16}$/;

function parseReviewCard(raw: unknown): ReviewCard | null {
  if (!isObject(raw)) return null;
  const id = raw["id"];
  if (typeof id !== "string" || !REVIEW_CARD_ID.test(id)) return null;
  const num = (v: unknown) => (typeof v === "number" ? v : 0);
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    id,
    lessonId: str(raw["lesson_id"]),
    lessonTitle: str(raw["lesson_title"]),
    front: str(raw["front"]),
    back: str(raw["back"]),
    pKnown: num(raw["p_known"]),
    intervalDays: num(raw["interval_days"]),
    dueAt: num(raw["due_at"]),
  };
}

function parseMastery(raw: unknown): MasterySummary {
  const o = isObject(raw) ? raw : {};
  const num = (v: unknown) => (typeof v === "number" ? v : 0);
  const lessons = (Array.isArray(o["lessons"]) ? o["lessons"] : []).flatMap((l: unknown) =>
    isObject(l) && typeof l["lesson_id"] === "string"
      ? [{ lessonId: l["lesson_id"], title: typeof l["title"] === "string" ? l["title"] : "", cards: num(l["cards"]), due: num(l["due"]), averagePKnown: num(l["average_p_known"]) }]
      : [],
  );
  return { total: num(o["total"]), due: num(o["due"]), mastered: num(o["mastered"]), averagePKnown: num(o["average_p_known"]), lessons };
}

function parseAuthState(raw: unknown): AuthState {
  const o = isObject(raw) ? raw : {};
  const u = isObject(o["user"]) ? o["user"] : null;
  const user =
    u !== null && typeof u["id"] === "string" && typeof u["username"] === "string"
      ? { id: u["id"], username: u["username"], ...(typeof u["email"] === "string" && u["email"] !== "" ? { email: u["email"] } : {}), ...(typeof u["created_at"] === "number" ? { createdAt: u["created_at"] } : {}) }
      : null;
  return { required: o["auth_required"] === true, user, ...(typeof o["sessions"] === "number" ? { sessions: o["sessions"] } : {}) };
}

export interface ApiClient {
  /** Who is signed in, and whether this server asks for sign-in at all. */
  authMe(signal?: AbortSignal): Promise<AuthState>;
  /** `username` is the username or the email address. */
  authLogin(username: string, password: string, signal?: AbortSignal): Promise<AuthState>;
  /** The invite code is the one the server's owner set (PODCLASS_INVITE_CODE); the very first account needs none. */
  authRegister(username: string, password: string, inviteCode: string, email?: string, signal?: AbortSignal): Promise<AuthState>;
  /** "Forgot password": the server emails a one-time link if the address has an account. It answers the same either way. */
  authForgot(email: string, signal?: AbortSignal): Promise<void>;
  /** Sets a new password from the emailed link's token. */
  authReset(token: string, newPassword: string, signal?: AbortSignal): Promise<void>;
  authLogout(signal?: AbortSignal): Promise<void>;
  /** Needs the current password. The server signs every other device out. */
  authChangePassword(currentPassword: string, newPassword: string, signal?: AbortSignal): Promise<void>;
  /** Ends every session of this person, including this one. */
  authLogoutAll(signal?: AbortSignal): Promise<void>;
  /** Makes review cards from a lesson's teaching segments (only the missing ones). */
  makeReviewCards(lessonId: string, signal?: AbortSignal): Promise<{ added: number; total: number }>;
  getDueCards(limit?: number, signal?: AbortSignal): Promise<ReviewCard[]>;
  gradeCard(cardId: string, grade: ReviewGrade, signal?: AbortSignal): Promise<ReviewCard>;
  getMastery(signal?: AbortSignal): Promise<MasterySummary>;
  /** Starts a short spoken lesson that revises the cards that are due; returns the lesson id. */
  makeRevisionEpisode(signal?: AbortSignal): Promise<string>;
  /** Starts a new agent conversation; returns its id. */
  agentCreate(signal?: AbortSignal): Promise<string>;
  /** Sends a message; the agent runs until it answers or needs approval (can take a minute). */
  agentSend(id: string, text: string, signal?: AbortSignal): Promise<AgentSnapshot>;
  /** Approve or reject the action the agent is waiting on. */
  agentDecide(id: string, approve: boolean, signal?: AbortSignal): Promise<AgentSnapshot>;
  /** What this server can do right now (no secrets). */
  getStatus(signal?: AbortSignal): Promise<ServerStatus>;
  /** Sends one tiny prompt to the language model and reports whether it answered and how fast. */
  testLlm(signal?: AbortSignal, kind?: "quick" | "long" | "json"): Promise<LlmTestResult>;
  getRecentCalls(signal?: AbortSignal): Promise<CallRecord[]>;
  /** Requests Google counted today, per model (the free daily allowance is small). */
  getUsage(signal?: AbortSignal): Promise<UsageRow[]>;
  /** The AI the person connected in Settings (never includes the key). */
  getConnection(signal?: AbortSignal): Promise<ConnectionInfo>;
  /** The signed-in person's own voices (consented recordings) and whether the add-on is running. */
  /** The lesson drawn as ideas joined by labelled arrows (made by the AI; `refresh` asks again). */
  /** Lists the factual claims in `text` and checks them against `source` (if given); quotes are verified by the server. */
  checkClaims(text: string, source: string, language: string, signal?: AbortSignal): Promise<ClaimCheck>;
  getConceptMap(lessonId: string, refresh?: boolean, signal?: AbortSignal): Promise<ConceptMap>;
  startQuiz(lessonId: string, count: number, signal?: AbortSignal): Promise<Quiz>;
  /** choice: 0-3, or -1 when skipped / out of time. */
  answerQuiz(quizId: string, index: number, choice: number, signal?: AbortSignal): Promise<Quiz>;
  /** The lesson's read-only link token, or null when it is not shared. */
  getShare(lessonId: string, signal?: AbortSignal): Promise<string | null>;
  /** Makes (or returns) the lesson's link token. */
  shareLesson(lessonId: string, signal?: AbortSignal): Promise<string>;
  /** Turns the link off; it stops working at once. */
  unshareLesson(lessonId: string, signal?: AbortSignal): Promise<void>;
  /** What a link shows. No sign-in needed. */
  getShared(token: string, signal?: AbortSignal): Promise<SharedLesson>;
  getLiveCharacters(signal?: AbortSignal): Promise<LiveCharacter[]>;
  /** One turn of the live call: the character answers in text and spoken audio. */
  liveTurn(input: LiveTurnInput, signal?: AbortSignal): Promise<LiveReply>;
  /** The voice for words already received (a slow or limited cloud voice never delays the words). */
  liveSpeak(input: Pick<LiveTurnInput, "character" | "language"> & { voice?: string }, text: string, signal?: AbortSignal): Promise<LiveVoice>;
  /** Starts an oral exam (viva) on a lesson: the AI writes the questions and keeps a hidden rubric. */
  startViva(lessonId: string, count: number, signal?: AbortSignal): Promise<VivaExam>;
  answerViva(examId: string, index: number, answer: string, signal?: AbortSignal): Promise<VivaExam>;
  /** The next guiding question; the conversation is kept by the page and sent each time. */
  socraticNext(lessonId: string, history: SocraticTurn[], signal?: AbortSignal): Promise<SocraticReply>;
  getOwnVoices(signal?: AbortSignal): Promise<OwnVoicesState>;
  /** The sentence this person must read aloud to give their consent. */
  getConsentStatement(name: string, signal?: AbortSignal): Promise<string>;
  createOwnVoice(input: OwnVoiceInput, signal?: AbortSignal): Promise<OwnVoice>;
  deleteOwnVoice(id: string, signal?: AbortSignal): Promise<void>;
  ownVoiceSampleUrl(id: string): string;
  saveConnection(input: ConnectionInput, signal?: AbortSignal): Promise<ConnectionInfo>;
  removeConnection(signal?: AbortSignal): Promise<ConnectionInfo>;
  testConnection(input: ConnectionInput, signal?: AbortSignal): Promise<LlmTestResult>;
  /** One real, timed call to Google (key, quick, long, json, lesson, podcast, voice, cloudvoice). */
  diagnose(step: string, signal?: AbortSignal): Promise<DiagnoseStep>;
  createLesson(request: CreateLessonRequest, signal?: AbortSignal): Promise<CreatedLesson>;
  getLesson(id: string, signal?: AbortSignal): Promise<Lesson>;
  listLessons(limit?: number, offset?: number, signal?: AbortSignal): Promise<LessonSummary[]>;
  cancelLesson(id: string, signal?: AbortSignal): Promise<void>;
  /** The voice library; `available` says what this server can really speak. */
  getVoices(signal?: AbortSignal): Promise<VoiceList>;
  /** Every language the server can write a lesson in, and whether it can also read it aloud. */
  getLanguages(signal?: AbortSignal): Promise<LanguageInfo[]>;
  /** The voice says one fixed sentence; play the returned address (see audioUrl). */
  previewVoice(id: string, signal?: AbortSignal): Promise<VoicePreview>;
  /** Current tutor state and every question and answer (poll this while an answer is being made). */
  getTutor(id: string, signal?: AbortSignal): Promise<TutorSnapshot>;
  /** The student finished listening to segment `index` (used for the end of the lesson). */
  tutorFinished(id: string, index: number, signal?: AbortSignal): Promise<TutorSnapshot>;
  /** Pauses the lesson at this exact place on the server. */
  tutorInterrupt(id: string, place: TutorPosition, signal?: AbortSignal): Promise<TutorSnapshot>;
  /** Asks a question; `question` may be empty for the quick-action styles. */
  tutorAsk(id: string, question: string, style: AnswerStyle, signal?: AbortSignal): Promise<TutorSnapshot>;
  /** Continue the lesson; the reply's `resume_at` is where. */
  tutorResume(id: string, signal?: AbortSignal): Promise<TutorSnapshot>;
  /** Does this server have speech-to-text, and for which languages? */
  getSpeechInput(signal?: AbortSignal): Promise<SpeechInput>;
  /** Turns a 16 kHz mono WAV recording into text. The student checks and edits the words before using them. */
  transcribe(recording: Blob, language?: string, signal?: AbortSignal): Promise<Transcript>;
  /** Sends a photo (JPEG or PNG). The server removes location and camera data and keeps only the picture. */
  uploadImage(photo: Blob, signal?: AbortSignal): Promise<ImageInfo>;
  /** Reads the text in an uploaded photo. The result is a suggestion for the student to check. */
  readImage(id: string, options?: { language?: Language; orientation?: number }, signal?: AbortSignal): Promise<OcrResult>;
  /** Removes an uploaded photo (the same answer whether or not it was still there). */
  deleteImage(id: string, signal?: AbortSignal): Promise<void>;
  /** Address of an uploaded photo for an <img>, or null when the id is not one of ours. */
  imageUrl(id: string): string | null;
  /** Starts writing a podcast script. The reply is only the id: poll getPodcast until it is "ready". */
  createPodcast(request: CreatePodcastRequest, signal?: AbortSignal): Promise<{ id: string }>;
  getPodcast(id: string, signal?: AbortSignal): Promise<Podcast>;
  listPodcasts(limit?: number, offset?: number, signal?: AbortSignal): Promise<PodcastSummary[]>;
  /** Replaces the script of a ready podcast. A script that breaks a rule is refused with every problem listed. */
  savePodcastScript(id: string, script: PodcastScriptInput, signal?: AbortSignal): Promise<Podcast>;
  /** Changes the named hosts' voices; the others keep theirs. Returns the voices now in use. */
  setPodcastVoices(id: string, voices: PodcastVoices, signal?: AbortSignal): Promise<PodcastVoices>;
  /** Voices the script and joins it into one episode. Poll getPodcast: audio.status becomes "done". */
  renderPodcast(id: string, signal?: AbortSignal): Promise<void>;
  cancelPodcastRender(id: string, signal?: AbortSignal): Promise<void>;
  /** Stops a script that is still being written. */
  cancelPodcast(id: string, signal?: AbortSignal): Promise<void>;
  deletePodcast(id: string, signal?: AbortSignal): Promise<void>;
  /** Starts a long listening session. The reply is only the id: poll getSession. */
  createSession(request: CreateSessionRequest, signal?: AbortSignal): Promise<{ id: string }>;
  getSession(id: string, signal?: AbortSignal): Promise<Session>;
  cancelSession(id: string, signal?: AbortSignal): Promise<void>;
  /** Writes the parts that are not ready yet (failed or cancelled sessions). */
  resumeSession(id: string, signal?: AbortSignal): Promise<void>;
  /** Tells the server which part is being listened to; it writes up to one part ahead. */
  setSessionPosition(id: string, part: number, signal?: AbortSignal): Promise<void>;
  deleteSession(id: string, signal?: AbortSignal): Promise<void>;
  deleteLesson(id: string, signal?: AbortSignal): Promise<void>;
  listLibrary(query?: LibraryQuery, signal?: AbortSignal): Promise<LibraryItem[]>;
  getProgress(kind: ItemKind, id: string, signal?: AbortSignal): Promise<Progress | null>;
  putProgress(kind: ItemKind, id: string, position: ListenPosition & { completed?: boolean }, signal?: AbortSignal): Promise<void>;
  createBookmark(kind: ItemKind, id: string, position: ListenPosition, note: string, signal?: AbortSignal): Promise<Bookmark>;
  listBookmarks(kind: ItemKind, id: string, signal?: AbortSignal): Promise<Bookmark[]>;
  deleteBookmark(id: string, signal?: AbortSignal): Promise<void>;
  /** URL of the SSE stream (EventSource cannot send headers, so this is a plain URL). */
  eventsUrl(id: string): string;
  /**
   * URL to play for a segment's `audio_url`, or null if it is not one of ours. The server's
   * text is data: only /api/v1/audio/<64 hex>.wav is ever handed to an <audio> element.
   */
  audioUrl(path: string | null): string | null;
}

export function createApiClient(options: ApiClientOptions = {}): ApiClient {
  const base = (options.baseUrl ?? "").replace(/\/+$/, "");
  const doFetch = options.fetchImpl ?? ((input, init) => fetch(input, init));

  async function request(path: string, init: RequestInit): Promise<unknown> {
    let response: Response;
    try {
      response = await doFetch(base + path, init);
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
      throw new ApiError(0, "network", "cannot reach the PodClass server", true);
    }
    const text = await response.text();
    let body: unknown = null;
    if (text.length > 0) {
      try {
        body = JSON.parse(text);
      } catch {
        body = null;
      }
    }
    if (!response.ok) {
      const envelope = isObject(body) && isObject(body["error"]) ? body["error"] : null;
      throw new ApiError(
        response.status,
        typeof envelope?.["code"] === "string" ? envelope["code"] : "http_error",
        typeof envelope?.["message"] === "string"
          ? envelope["message"] === "no such endpoint"
            ? OUTDATED_SERVER_MESSAGE
            : envelope["message"]
          : envelope === null && (response.status === 502 || response.status === 503 || response.status === 504)
            ? "The PodClass server is not running or cannot be reached. Start the backend (podclass_server.exe --port 8080), then try again."
            : envelope === null && (response.status === 404 || response.status === 405)
              ? NO_SERVER_MESSAGE
              : `HTTP ${response.status}`,
        typeof envelope?.["retryable"] === "boolean" ? envelope["retryable"] : response.status >= 500,
        typeof envelope?.["request_id"] === "string" ? envelope["request_id"] : null,
      );
    }
    return body;
  }

  const json = (body: unknown): RequestInit => ({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const podcastPath = (id: string): string => {
    if (!PODCAST_ID.test(id)) bad("podcast id");
    return `/api/v1/podcasts/${id}`;
  };
  const sessionPath = (id: string): string => {
    if (!SESSION_ID.test(id)) bad("session id");
    return `/api/v1/sessions/${id}`;
  };
  const itemPath = (kind: ItemKind, id: string): string => {
    const ok = kind === "lesson" ? LESSON_ID_RE.test(id) : kind === "podcast" ? PODCAST_ID.test(id) : SESSION_ID.test(id);
    if (!KINDS.includes(kind) || !ok) bad("item id");
    return `${kind}/${id}`;
  };
  const tutorPath = (id: string) => `/api/v1/lessons/${encodeURIComponent(id)}/tutor`;

  return {
    async createLesson(req, signal) {
      const body = await request("/api/v1/lessons", { ...json(req), ...(signal ? { signal } : {}) });
      if (!isObject(body) || typeof body["id"] !== "string") bad("create response");
      return { id: body["id"], status: "generating" };
    },
    async getLesson(id, signal) {
      return parseLesson(await request(`/api/v1/lessons/${encodeURIComponent(id)}`, signal ? { signal } : {}));
    },
    async listLessons(limit = 20, offset = 0, signal) {
      const body = await request(
        `/api/v1/lessons?limit=${limit}&offset=${offset}`,
        signal ? { signal } : {},
      );
      if (!isObject(body) || !Array.isArray(body["lessons"])) bad("lesson list");
      return body["lessons"].map(parseSummary);
    },
    async cancelLesson(id, signal) {
      await request(`/api/v1/lessons/${encodeURIComponent(id)}/cancel`, {
        method: "POST",
        ...(signal ? { signal } : {}),
      });
    },
    async getVoices(signal) {
      return parseVoices(await request("/api/v1/voices", signal ? { signal } : {}));
    },
    async getLanguages(signal) {
      return parseLanguages(await request("/api/v1/languages", signal ? { signal } : {}));
    },
    async previewVoice(id, signal) {
      return parseVoicePreview(
        await request(`/api/v1/voices/${encodeURIComponent(id)}/preview`, signal ? { signal } : {}),
      );
    },
    async getTutor(id, signal) {
      return parseTutor(await request(`${tutorPath(id)}`, signal ? { signal } : {}));
    },
    async tutorFinished(id, index, signal) {
      return parseTutor(await request(`${tutorPath(id)}/segment-finished`, { ...json({ index }), ...(signal ? { signal } : {}) }));
    },
    async tutorInterrupt(id, place, signal) {
      return parseTutor(await request(`${tutorPath(id)}/interrupt`, { ...json(place), ...(signal ? { signal } : {}) }));
    },
    async tutorAsk(id, question, style, signal) {
      const body = question.trim() === "" ? { style } : { question, style };
      return parseTutor(await request(`${tutorPath(id)}/questions`, { ...json(body), ...(signal ? { signal } : {}) }));
    },
    async tutorResume(id, signal) {
      return parseTutor(await request(`${tutorPath(id)}/resume`, { method: "POST", ...(signal ? { signal } : {}) }));
    },
    async authMe(signal) {
      return parseAuthState(await request("/api/v1/auth/me", signal ? { signal } : {}));
    },
    async authLogin(username, password, signal) {
      const body = await request("/api/v1/auth/login", { ...json({ username, password }), ...(signal ? { signal } : {}) });
      return { required: true, user: parseAuthState(body).user };
    },
    async authRegister(username, password, inviteCode, email, signal) {
      const body = await request("/api/v1/auth/register", {
        ...json({ username, password, invite_code: inviteCode, ...(email !== undefined && email !== "" ? { email } : {}) }),
        ...(signal ? { signal } : {}),
      });
      return { required: true, user: parseAuthState(body).user };
    },
    async authForgot(email, signal) {
      await request("/api/v1/auth/forgot", { ...json({ email }), ...(signal ? { signal } : {}) });
    },
    async authReset(token, newPassword, signal) {
      await request("/api/v1/auth/reset", { ...json({ token, new_password: newPassword }), ...(signal ? { signal } : {}) });
    },
    async authLogout(signal) {
      await request("/api/v1/auth/logout", { ...json({}), ...(signal ? { signal } : {}) });
    },
    async authChangePassword(currentPassword, newPassword, signal) {
      await request("/api/v1/auth/password", { ...json({ current_password: currentPassword, new_password: newPassword }), ...(signal ? { signal } : {}) });
    },
    async authLogoutAll(signal) {
      await request("/api/v1/auth/logout-all", { ...json({}), ...(signal ? { signal } : {}) });
    },
    async makeReviewCards(lessonId, signal) {
      if (!LESSON_ID_RE.test(lessonId)) bad("lesson id");
      const body = await request(`/api/v1/lessons/${lessonId}/review-cards`, { method: "POST", ...(signal ? { signal } : {}) });
      const o = isObject(body) ? body : {};
      return { added: typeof o["added"] === "number" ? o["added"] : 0, total: typeof o["total"] === "number" ? o["total"] : 0 };
    },
    async getDueCards(limit = 10, signal) {
      const body = await request(`/api/v1/review/due?limit=${limit}`, signal ? { signal } : {});
      const cards = isObject(body) && Array.isArray(body["cards"]) ? body["cards"] : [];
      return cards.flatMap((c: unknown) => {
        const card = parseReviewCard(c);
        return card === null ? [] : [card];
      });
    },
    async gradeCard(cardId, grade, signal) {
      if (!REVIEW_CARD_ID.test(cardId)) bad("card id");
      const card = parseReviewCard(await request(`/api/v1/review/cards/${cardId}/grade`, { ...json({ grade }), ...(signal ? { signal } : {}) }));
      if (card === null) throw new ApiError(502, "bad_response", "the server sent an unexpected card", false);
      return card;
    },
    async makeRevisionEpisode(signal) {
      const body = await request("/api/v1/review/episode", { method: "POST", ...(signal ? { signal } : {}) });
      const id = isObject(body) ? body["lesson_id"] : null;
      if (typeof id !== "string" || !LESSON_ID_RE.test(id)) throw new ApiError(502, "bad_response", "the server sent an unexpected lesson id", false);
      return id;
    },
    async getMastery(signal) {
      return parseMastery(await request("/api/v1/review/summary", signal ? { signal } : {}));
    },
    async agentCreate(signal) {
      const body = await request("/api/v1/agent/conversations", { method: "POST", ...(signal ? { signal } : {}) });
      const id = isObject(body) ? body["id"] : null;
      if (typeof id !== "string" || !AGENT_ID.test(id)) throw new ApiError(502, "bad_response", "the server sent an unexpected agent id", false);
      return id;
    },
    async agentSend(id, text, signal) {
      if (!AGENT_ID.test(id)) bad("agent id");
      return parseAgentSnapshot(await request(`/api/v1/agent/conversations/${id}/messages`, { ...json({ text }), ...(signal ? { signal } : {}) }));
    },
    async agentDecide(id, approve, signal) {
      if (!AGENT_ID.test(id)) bad("agent id");
      return parseAgentSnapshot(await request(`/api/v1/agent/conversations/${id}/decision`, { ...json({ approve }), ...(signal ? { signal } : {}) }));
    },
    async getStatus(signal) {
      return parseServerStatus(await request("/api/v1/status", signal ? { signal } : {}));
    },
    async diagnose(step, signal) {
      const raw = await request(`/api/v1/status/diagnose?step=${encodeURIComponent(step)}`, { method: "POST", ...(signal ? { signal } : {}) });
      const o = isObject(raw) ? raw : {};
      return {
        step,
        ok: o["ok"] === true,
        ms: typeof o["ms"] === "number" ? o["ms"] : 0,
        detail: typeof o["detail"] === "string" ? o["detail"] : "",
        hint: typeof o["hint"] === "string" ? o["hint"] : "",
      };
    },
    async getRecentCalls(signal) {
      const raw = await request("/api/v1/status/calls", signal ? { signal } : {});
      const list = isObject(raw) && Array.isArray(raw["calls"]) ? raw["calls"] : [];
      return list.filter(isObject).map((c) => ({
        at: typeof c["at"] === "number" ? c["at"] : 0,
        kind: typeof c["kind"] === "string" ? c["kind"] : "",
        target: typeof c["target"] === "string" ? c["target"] : "",
        outcome: typeof c["outcome"] === "string" ? c["outcome"] : "",
        ms: typeof c["ms"] === "number" ? c["ms"] : 0,
      }));
    },
    async checkClaims(text, source, language, signal) {
      const o = await request("/api/v1/claims/check", { ...json({ text, source, language }), ...(signal ? { signal } : {}) });
      const r = isObject(o) ? o : {};
      const verdicts: ClaimVerdict[] = ["supported", "contradicted", "not_found", "unchecked"];
      return {
        checkedAgainstSource: r["checked_against_source"] === true,
        claims: (Array.isArray(r["claims"]) ? r["claims"] : []).flatMap((c) => {
          if (!isObject(c) || typeof c["claim"] !== "string") return [];
          const v = verdicts.find((x) => x === c["verdict"]) ?? "unchecked";
          return [{ claim: c["claim"], verdict: v, quote: typeof c["quote"] === "string" ? c["quote"] : "", note: typeof c["note"] === "string" ? c["note"] : "" }];
        }),
      };
    },
    async getShare(lessonId, signal) {
      const o = await request(`/api/v1/lessons/${encodeURIComponent(lessonId)}/share`, signal ? { signal } : {});
      return isObject(o) && o["shared"] === true && typeof o["token"] === "string" ? o["token"] : null;
    },
    async shareLesson(lessonId, signal) {
      const o = await request(`/api/v1/lessons/${encodeURIComponent(lessonId)}/share`, { method: "POST", ...(signal ? { signal } : {}) });
      if (!isObject(o) || typeof o["token"] !== "string") bad("share");
      return o["token"];
    },
    async unshareLesson(lessonId, signal) {
      await request(`/api/v1/lessons/${encodeURIComponent(lessonId)}/share`, { method: "DELETE", ...(signal ? { signal } : {}) });
    },
    async getShared(token, signal) {
      const str = (v: unknown) => (typeof v === "string" ? v : "");
      const o = await request(`/api/v1/shared/${encodeURIComponent(token)}`, signal ? { signal } : {});
      if (!isObject(o) || !Array.isArray(o["parts"])) bad("shared lesson");
      return {
        title: str(o["title"]),
        language: str(o["language"]),
        level: str(o["level"]),
        parts: o["parts"].flatMap((p) =>
          isObject(p) && typeof p["index"] === "number"
            ? [{ index: p["index"], text: str(p["display_text"]), audioUrl: typeof p["audio_url"] === "string" ? p["audio_url"] : null }]
            : [],
        ),
      };
    },
    async getConceptMap(lessonId, refresh, signal) {
      const o = await request(`/api/v1/lessons/${encodeURIComponent(lessonId)}/concept-map${refresh ? "?refresh=1" : ""}`, signal ? { signal } : {});
      const r = isObject(o) ? o : {};
      const str = (v: unknown) => (typeof v === "string" ? v : "");
      return {
        lessonId: str(r["lesson_id"]),
        title: str(r["title"]),
        nodes: (Array.isArray(r["nodes"]) ? r["nodes"] : []).flatMap((n) => (isObject(n) && str(n["id"]) !== "" ? [{ id: str(n["id"]), label: str(n["label"]), summary: str(n["summary"]) }] : [])),
        edges: (Array.isArray(r["edges"]) ? r["edges"] : []).flatMap((e) => (isObject(e) && str(e["from"]) !== "" && str(e["to"]) !== "" ? [{ from: str(e["from"]), to: str(e["to"]), label: str(e["label"]) }] : [])),
      };
    },
    async getLiveCharacters(signal) {
      const o = await request("/api/v1/live/characters", signal ? { signal } : {});
      const list = isObject(o) && Array.isArray(o["characters"]) ? o["characters"] : [];
      return list.flatMap((c) =>
        isObject(c) && typeof c["id"] === "string" && typeof c["name"] === "string"
          ? [{ id: c["id"], name: c["name"], tagline: typeof c["tagline"] === "string" ? c["tagline"] : "" }]
          : [],
      );
    },
    async liveSpeak(input, text, signal) {
      const o = await request("/api/v1/live/speak", { ...json({ character: input.character, language: input.language, text, ...(input.voice ? { voice: input.voice } : {}) }), ...(signal ? { signal } : {}) });
      const r = isObject(o) ? o : {};
      const timings = isObject(r["timings_ms"]) ? r["timings_ms"] : {};
      return {
        audioUrl: typeof r["audio_url"] === "string" ? r["audio_url"] : null,
        durationMs: typeof r["duration_ms"] === "number" ? r["duration_ms"] : 0,
        note: typeof r["note"] === "string" ? r["note"] : "",
        ttsMs: typeof timings["tts"] === "number" ? timings["tts"] : 0,
      };
    },
    async liveTurn(input, signal) {
      const body = {
        character: input.character, language: input.language, native_language: input.nativeLanguage, mode: input.mode,
        level: input.level, history: input.history, text: input.text,
        ...(input.speak === false ? { speak: false } : {}),
        ...(input.voice ? { voice: input.voice } : {}),
      };
      const o = await request("/api/v1/live/turn", { ...json(body), ...(signal ? { signal } : {}) });
      const r = isObject(o) ? o : {};
      const timings = isObject(r["timings_ms"]) ? r["timings_ms"] : {};
      return {
        say: typeof r["say"] === "string" ? r["say"] : "",
        explain: typeof r["explain"] === "string" ? r["explain"] : "",
        correction: typeof r["correction"] === "string" ? r["correction"] : "",
        audioUrl: typeof r["audio_url"] === "string" ? r["audio_url"] : null,
        durationMs: typeof r["duration_ms"] === "number" ? r["duration_ms"] : 0,
        note: typeof r["note"] === "string" ? r["note"] : "",
        llmMs: typeof timings["llm"] === "number" ? timings["llm"] : 0,
        ttsMs: typeof timings["tts"] === "number" ? timings["tts"] : 0,
      };
    },
    async startQuiz(lessonId, count, signal) {
      return parseQuiz(await request(`/api/v1/lessons/${encodeURIComponent(lessonId)}/quiz`, { ...json({ count }), ...(signal ? { signal } : {}) }));
    },
    async answerQuiz(quizId, index, choice, signal) {
      return parseQuiz(await request(`/api/v1/quizzes/${encodeURIComponent(quizId)}/answer`, { ...json({ index, choice }), ...(signal ? { signal } : {}) }));
    },
    async startViva(lessonId, count, signal) {
      return parseViva(await request(`/api/v1/lessons/${encodeURIComponent(lessonId)}/viva`, { ...json({ count }), ...(signal ? { signal } : {}) }));
    },
    async answerViva(examId, index, answer, signal) {
      return parseViva(await request(`/api/v1/vivas/${encodeURIComponent(examId)}/answer`, { ...json({ index, answer }), ...(signal ? { signal } : {}) }));
    },
    async socraticNext(lessonId, history, signal) {
      const o = await request(`/api/v1/lessons/${encodeURIComponent(lessonId)}/socratic`, { ...json({ history }), ...(signal ? { signal } : {}) });
      const r = isObject(o) ? o : {};
      return {
        question: typeof r["question"] === "string" ? r["question"] : "",
        hintLevel: typeof r["hint_level"] === "number" ? r["hint_level"] : 0,
        understood: r["understood"] === true,
        wrapUp: typeof r["wrap_up"] === "string" ? r["wrap_up"] : "",
      };
    },
    async getOwnVoices(signal) {
      return parseOwnVoices(await request("/api/v1/own-voices", signal ? { signal } : {}));
    },
    async getConsentStatement(name, signal) {
      const raw = await request(`/api/v1/own-voices/consent?name=${encodeURIComponent(name)}`, signal ? { signal } : {});
      return isObject(raw) && typeof raw["statement"] === "string" ? raw["statement"] : "";
    },
    async createOwnVoice(input, signal) {
      const body = {
        name: input.name,
        language: input.language,
        reference_text: input.referenceText,
        consent_text: input.consentText,
        sample_wav: await blobToBase64(input.sample),
        consent_wav: await blobToBase64(input.consent),
      };
      return parseOwnVoice(await request("/api/v1/own-voices", { ...json(body), ...(signal ? { signal } : {}) }));
    },
    async deleteOwnVoice(id, signal) {
      await request(`/api/v1/own-voices/${encodeURIComponent(id)}`, { method: "DELETE", ...(signal ? { signal } : {}) });
    },
    ownVoiceSampleUrl(id) {
      return `${base}/api/v1/own-voices/${encodeURIComponent(id)}/sample`;
    },
    async getConnection(signal) {
      return parseConnection(await request("/api/v1/connection", signal ? { signal } : {}));
    },
    async saveConnection(input, signal) {
      return parseConnection(await request("/api/v1/connection", { ...json(connectionBody(input)), method: "PUT", ...(signal ? { signal } : {}) }));
    },
    async removeConnection(signal) {
      return parseConnection(await request("/api/v1/connection", { method: "DELETE", ...(signal ? { signal } : {}) }));
    },
    async testConnection(input, signal) {
      return parseLlmTest(await request("/api/v1/connection/test", { ...json(connectionBody(input)), method: "POST", ...(signal ? { signal } : {}) }));
    },
    async getUsage(signal) {
      const raw = await request("/api/v1/status/usage", signal ? { signal } : {});
      const list = isObject(raw) && Array.isArray(raw["models"]) ? raw["models"] : [];
      return list.filter(isObject).map((m) => ({
        kind: typeof m["kind"] === "string" ? m["kind"] : "",
        model: typeof m["model"] === "string" ? m["model"] : "",
        used: typeof m["used"] === "number" ? m["used"] : 0,
        limit: typeof m["limit"] === "number" ? m["limit"] : null,
        exhausted: m["exhausted"] === true,
      }));
    },
    async testLlm(signal, kind = "quick") {
      return parseLlmTest(
        await request(`/api/v1/status/test-llm${kind === "quick" ? "" : `?kind=${kind}`}`, { method: "POST", ...(signal ? { signal } : {}) }),
      );
    },
    async getSpeechInput(signal) {
      return parseSpeechInput(await request("/api/v1/stt", signal ? { signal } : {}));
    },
    async transcribe(recording, language, signal) {
      return parseTranscript(
        await request(`/api/v1/stt${language ? `?language=${language}` : ""}`, {
          method: "POST",
          headers: { "Content-Type": "audio/wav" },
          body: recording,
          ...(signal ? { signal } : {}),
        }),
      );
    },
    async uploadImage(photo, signal) {
      return parseImageInfo(
        await request("/api/v1/images", {
          method: "POST",
          headers: { "Content-Type": photo.type },
          body: photo,
          ...(signal ? { signal } : {}),
        }),
      );
    },
    async readImage(id, options = {}, signal) {
      if (!IMAGE_ID.test(id)) bad("image id");
      const query =
        options.orientation !== undefined && options.orientation >= 1 && options.orientation <= 8
          ? `?orientation=${Math.trunc(options.orientation)}`
          : "";
      return parseOcr(
        await request(`/api/v1/images/${id}/ocr${query}`, {
          ...json(options.language !== undefined ? { language: options.language } : {}),
          ...(signal ? { signal } : {}),
        }),
      );
    },
    async deleteImage(id, signal) {
      if (!IMAGE_ID.test(id)) bad("image id");
      await request(`/api/v1/images/${id}`, { method: "DELETE", ...(signal ? { signal } : {}) });
    },
    async createPodcast(req, signal) {
      const body = await request("/api/v1/podcasts", { ...json(req), ...(signal ? { signal } : {}) });
      if (!isObject(body) || typeof body["id"] !== "string" || !PODCAST_ID.test(body["id"])) bad("create response");
      return { id: body["id"] };
    },
    async getPodcast(id, signal) {
      return parsePodcast(await request(podcastPath(id), signal ? { signal } : {}));
    },
    async listPodcasts(limit = 20, offset = 0, signal) {
      const body = await request(`/api/v1/podcasts?limit=${limit}&offset=${offset}`, signal ? { signal } : {});
      if (!isObject(body) || !Array.isArray(body["podcasts"])) bad("podcast list");
      return body["podcasts"].map(parsePodcastSummary);
    },
    async savePodcastScript(id, script, signal) {
      return parsePodcast(await request(`${podcastPath(id)}/script`, { ...json(script), method: "PUT", ...(signal ? { signal } : {}) }));
    },
    async setPodcastVoices(id, voices, signal) {
      const body = await request(`${podcastPath(id)}/voices`, { ...json(voices), method: "PUT", ...(signal ? { signal } : {}) });
      if (!isObject(body)) bad("voices response");
      return parsePodcastVoices(body["voices"]);
    },
    async renderPodcast(id, signal) {
      await request(`${podcastPath(id)}/render`, { method: "POST", ...(signal ? { signal } : {}) });
    },
    async cancelPodcastRender(id, signal) {
      await request(`${podcastPath(id)}/render/cancel`, { method: "POST", ...(signal ? { signal } : {}) });
    },
    async cancelPodcast(id, signal) {
      await request(`${podcastPath(id)}/cancel`, { method: "POST", ...(signal ? { signal } : {}) });
    },
    async deletePodcast(id, signal) {
      await request(podcastPath(id), { method: "DELETE", ...(signal ? { signal } : {}) });
    },
    async createSession(req, signal) {
      const body = await request("/api/v1/sessions", { ...json(req), ...(signal ? { signal } : {}) });
      if (!isObject(body) || typeof body["id"] !== "string" || !SESSION_ID.test(body["id"])) bad("create response");
      return { id: body["id"] };
    },
    async getSession(id, signal) {
      return parseSession(await request(sessionPath(id), signal ? { signal } : {}));
    },
    async cancelSession(id, signal) {
      await request(`${sessionPath(id)}/cancel`, { method: "POST", ...(signal ? { signal } : {}) });
    },
    async resumeSession(id, signal) {
      await request(`${sessionPath(id)}/resume`, { method: "POST", ...(signal ? { signal } : {}) });
    },
    async setSessionPosition(id, part, signal) {
      await request(`${sessionPath(id)}/position`, { ...json({ part }), method: "PUT", ...(signal ? { signal } : {}) });
    },
    async deleteSession(id, signal) {
      await request(sessionPath(id), { method: "DELETE", ...(signal ? { signal } : {}) });
    },
    async deleteLesson(id, signal) {
      await request(`/api/v1/lessons/${itemPath("lesson", id).split("/")[1]}`, { method: "DELETE", ...(signal ? { signal } : {}) });
    },
    async listLibrary(query = {}, signal) {
      const params = new URLSearchParams();
      const text = (query.q ?? "").trim();
      if (text !== "") params.set("q", text.slice(0, 100));
      if (query.kind !== undefined) params.set("kind", query.kind);
      if (query.inProgress === true) params.set("filter", "in_progress");
      params.set("limit", String(query.limit ?? 50));
      params.set("offset", String(query.offset ?? 0));
      const body = await request(`/api/v1/library?${params.toString()}`, signal ? { signal } : {});
      if (!isObject(body) || !Array.isArray(body["items"])) bad("library");
      return body["items"].map(parseLibraryItem);
    },
    async getProgress(kind, id, signal) {
      const body = await request(`/api/v1/progress/${itemPath(kind, id)}`, signal ? { signal } : {});
      if (!isObject(body)) bad("progress");
      return parseProgress(body["progress"]);
    },
    async putProgress(kind, id, position, signal) {
      await request(`/api/v1/progress/${itemPath(kind, id)}`, { ...json(position), method: "PUT", ...(signal ? { signal } : {}) });
    },
    async createBookmark(kind, id, position, note, signal) {
      itemPath(kind, id);
      return parseBookmark(await request("/api/v1/bookmarks", { ...json({ kind, id, ...position, note }), ...(signal ? { signal } : {}) }));
    },
    async listBookmarks(kind, id, signal) {
      const params = new URLSearchParams({ kind, id });
      itemPath(kind, id);
      const body = await request(`/api/v1/bookmarks?${params.toString()}`, signal ? { signal } : {});
      if (!isObject(body) || !Array.isArray(body["bookmarks"])) bad("bookmark list");
      return body["bookmarks"].map(parseBookmark);
    },
    async deleteBookmark(id, signal) {
      if (!BOOKMARK_ID.test(id)) bad("bookmark id");
      await request(`/api/v1/bookmarks/${id}`, { method: "DELETE", ...(signal ? { signal } : {}) });
    },
    imageUrl: (id) => (IMAGE_ID.test(id) ? `${base}/api/v1/images/${id}` : null),
    eventsUrl: (id) => `${base}/api/v1/lessons/${encodeURIComponent(id)}/events`,
    audioUrl: (path) => (path !== null && AUDIO_PATH.test(path) ? base + path : null),
  };
}
