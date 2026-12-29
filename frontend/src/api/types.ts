// Types of API_SPECIFICATION.md. Hand-written on purpose: the contract is small, and the
// parsers in client.ts check every response against these shapes at run time.

export type LessonStatus = "generating" | "completed" | "failed" | "cancelled";
/** A language code from the server's list (GET /api/v1/languages): "en", "de", "hinglish", "ar-eg", ... */
export type Language = string;
export type Level = "school" | "undergraduate" | "postgraduate";

export interface Segment {
  index: number;
  kind: string;
  /** Shown on screen; may contain LaTeX or code. */
  display_text: string;
  /** What was voiced: plain words only. */
  spoken_text: string;
  /** null when no voice exists for the lesson's language (text-only lesson). */
  audio_url: string | null;
  duration_ms: number;
  /** Share of this part's sentences whose words appear in the student's notes (0..1); null = not checked. Word overlap, not a truth check. */
  grounding: number | null;
}

export interface LessonError {
  code: string;
  message: string;
}

export interface Lesson {
  id: string;
  status: LessonStatus;
  title: string;
  language: string;
  level: string;
  /** Voice persona id; "" for a lesson from a server that predates voices. */
  voice: string;
  error: LessonError | null;
  /** Why a finished lesson has no sound (for example the voice service refused); null when it is voiced. */
  audio_note?: string | null;
  /** What the server is doing right now while a lesson is being made. */
  stage?: string | null;
  created_at: number;
  updated_at: number;
  segments: Segment[];
}

export interface LessonSummary {
  id: string;
  status: LessonStatus;
  title: string;
  language: string;
  level: string;
  created_at: number;
  segment_count: number;
}

export interface CreateLessonRequest {
  notes: string;
  language?: Language;
  level?: Level;
  /** A voice id from GET /voices that speaks the language; omitted = the language's default. */
  voice?: string;
}

/** One entry of the voice library (API_SPECIFICATION.md, GET /voices). */
export interface VoiceInfo {
  id: string;
  name: string;
  /** What the voice speaks: "en" or "hi" (Hinglish lessons use the Hindi voices). */
  language: string;
  description: string;
  /** False when this server cannot speak it (no speech model, or Hindi without espeak-ng). */
  available: boolean;
}

export interface VoiceList {
  voices: VoiceInfo[];
  default_voice: Record<string, string>;
}

export interface LanguageInfo {
  code: string;
  name: string;
  native_name: string;
  region: string;
  rtl: boolean;
  /** True when a voice on this server can read it aloud; false = the lesson is shown as text only. */
  speech: boolean;
  /** True when the app has voices for it at all (false = text only everywhere). */
  has_voice_pack: boolean;
  note: string;
}

export interface VoicePreview {
  voice: string;
  audio_url: string;
  duration_ms: number;
}

export interface CreatedLesson {
  id: string;
  status: "generating";
}

/** The terminal events of the SSE stream, as named in the specification. */
export const TERMINAL_EVENTS = ["lesson.completed", "lesson.failed", "lesson.cancelled"] as const;
export type TerminalEvent = (typeof TERMINAL_EVENTS)[number];

// ---- Tutor (API_SPECIFICATION.md, section 2b) ------------------------------------------------

export type TutorStateName =
  | "idle"
  | "generating"
  | "playing"
  | "buffering"
  | "interrupted"
  | "answering"
  | "answer_playing"
  | "completed"
  | "failed";
export type AnswerStyle = "free" | "simpler" | "deeper" | "example" | "quiz";
export type AnswerStatus = "pending" | "ready" | "failed" | "cancelled";

export interface TutorPosition {
  segment_index: number;
  offset_ms: number;
}

export interface TutorAnswer {
  id: number;
  question: string;
  style: string;
  status: AnswerStatus;
  /** Where the student was interrupted; null for a question asked after the lesson. */
  about: TutorPosition | null;
  /** What is shown (may hold LaTeX). Empty until the answer is ready. */
  display_text: string;
  /** What is voiced: plain words. */
  spoken_text: string;
  audio_url: string | null;
  duration_ms: number;
  error: string | null;
}

export interface TutorSnapshot {
  state: TutorStateName;
  current_segment: number;
  segments_ready: number;
  generation_finished: boolean;
  generation_failed: boolean;
  resume_point: TutorPosition | null;
  /** The id of the answer being made, or null. */
  active_answer: number | null;
  answers: TutorAnswer[];
  /** Only in the reply to resume: exactly where to continue. */
  resume_at: TutorPosition | null;
}

/** Longest question the server accepts, in bytes of UTF-8 (a Hindi letter is 3 bytes). */
export const MAX_QUESTION_BYTES = 2000;

/** Largest photo the server accepts (API_SPECIFICATION.md, section 2c). */
export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

export interface ImageInfo {
  id: string;
  width: number;
  height: number;
  /** 1..8; the stored file no longer carries it, so it is passed back when reading the photo. */
  exif_orientation: number;
}

export type OcrKind = "text" | "heading" | "math" | "code" | "list";

export interface OcrBlock {
  kind: OcrKind;
  text: string;
  /** The reader's own estimate (0..1), not a calibrated probability. */
  confidence: number;
  /** True for low confidence, anything the reader was unsure of, and every equation. */
  needs_review: boolean;
}

export interface OcrResult {
  image: string;
  engine: string;
  needs_review_count: number;
  blocks: OcrBlock[];
}

export interface SpeechInput {
  available: boolean;
  /** Languages the server can transcribe: "en", "hi". */
  languages: string[];
}

export interface Transcript {
  text: string;
  language: string;
  duration_ms: number;
}

// ---- Podcast studio (API_SPECIFICATION.md, section 2d) ---------------------------------------

export type HostRole = "presenter" | "expert" | "student";
export const HOST_ROLES: readonly HostRole[] = ["presenter", "expert", "student"];
export type PodcastStatus = "generating" | "ready" | "failed" | "cancelled";
export type RenderStatus = "none" | "rendering" | "done" | "failed" | "cancelled";

export interface PodcastTurn {
  index: number;
  speaker: HostRole;
  text: string;
  /** null until this turn has been voiced. */
  audio_url: string | null;
  duration_ms: number | null;
}

export interface PodcastAudio {
  status: RenderStatus;
  /** The finished episode (only when status is "done"). */
  url: string | null;
  duration_ms: number | null;
  error: LessonError | null;
}

/** A voice id for each host that is in the episode ("student" only in 3-host episodes). */
export type PodcastVoices = Partial<Record<HostRole, string>>;

export interface Podcast {
  id: string;
  status: PodcastStatus;
  title: string;
  language: string;
  hosts: 2 | 3;
  minutes: number;
  voices: PodcastVoices;
  turns: PodcastTurn[];
  audio: PodcastAudio;
  word_count: number;
  error: LessonError | null;
  created_at: number;
  updated_at: number;
}

export interface PodcastSummary {
  id: string;
  status: PodcastStatus;
  title: string;
  language: string;
  hosts: 2 | 3;
  minutes: number;
  turn_count: number;
  created_at: number;
}

export interface CreatePodcastRequest {
  notes: string;
  language?: string;
  hosts?: 2 | 3;
  minutes?: number;
  /** Only the hosts to choose a voice for; the rest get the default for their role. */
  voices?: PodcastVoices;
}

export interface PodcastScriptInput {
  title: string;
  language: string;
  turns: Array<{ speaker: HostRole; text: string }>;
}

/** Limits of the podcast request (API_SPECIFICATION.md). */
export const MIN_PODCAST_MINUTES = 1;
export const MAX_PODCAST_MINUTES = 30;
/** The pause the server puts between two turns; used to follow the speaker while the episode plays. */
export const PODCAST_PAUSE_MS = 400;

// ---- Long sessions, library, progress and bookmarks (API_SPECIFICATION.md, sections 2e-2g) ----

export type SessionStatus = "planning" | "running" | "completed" | "failed" | "cancelled";
export type SessionPartStatus = "pending" | "generating" | "ready" | "failed";

export interface SessionPart {
  index: number;
  title: string;
  focus: string;
  minutes: number;
  status: SessionPartStatus;
  /** The ordinary lesson that holds this part's segments; null until the part has been started. */
  lesson_id: string | null;
}

export interface Session {
  id: string;
  status: SessionStatus;
  title: string;
  language: string;
  level: string;
  voice: string;
  minutes: number;
  planned_minutes: number;
  playing_part: number;
  parts: SessionPart[];
  error: LessonError | null;
  created_at: number;
  updated_at: number;
}

export interface CreateSessionRequest {
  notes: string;
  language?: string;
  level?: string;
  voice?: string;
  minutes?: number;
}

/** Limits of the session request (API_SPECIFICATION.md section 2f). */
export const MIN_SESSION_MINUTES = 6;
export const MAX_SESSION_MINUTES = 60;

export type ItemKind = "lesson" | "podcast" | "session";
export const ITEM_KINDS: readonly ItemKind[] = ["lesson", "podcast", "session"];

/** Where a listener is: `part` is a session part (0 otherwise), `segment` a lesson segment or podcast turn. */
export interface ListenPosition {
  part: number;
  segment: number;
  offset_ms: number;
}

export interface Progress extends ListenPosition {
  completed: boolean;
  updated_at: number;
}

export interface Bookmark extends ListenPosition {
  id: string;
  kind: ItemKind;
  item_id: string;
  note: string;
  created_at: number;
}

export interface LibraryItem {
  kind: ItemKind;
  id: string;
  title: string;
  language: string;
  status: string;
  created_at: number;
  duration_ms: number;
  parts: number;
  bookmarks: number;
  progress: Progress | null;
}

export interface LibraryQuery {
  q?: string;
  kind?: ItemKind;
  inProgress?: boolean;
  limit?: number;
  offset?: number;
}

/** What this server can do right now (GET /api/v1/status). Never contains a key. */
export interface ServerStatus {
  llm: { providers: string[]; geminiModel: string; geminiKeySet: boolean; geminiKeyKind: string; geminiKeyLength: number; groqKeySet: boolean; timeoutSeconds: number; health?: Array<{ name: string; ready: boolean; cooldownSeconds: number; lastError: string }> };
  speech: { on: boolean; hindi: boolean; languages: string[]; cloud: boolean };
  listening: { on: boolean; hindi: boolean; languages: string[] };
  photoReading: boolean;
}

export interface DiagnoseStep {
  step: string;
  ok: boolean;
  ms: number;
  detail: string;
  hint: string;
}

export interface CallRecord {
  at: number;
  kind: string;
  target: string;
  outcome: string;
  ms: number;
}

export interface OwnVoice {
  id: string;
  name: string;
  /** The voice language it speaks, e.g. "en" or "hi". */
  language: string;
  createdAt: number;
  sampleMs: number;
}

export interface OwnVoicesState {
  /** Is the optional own-voice add-on running on the server? */
  addonReady: boolean;
  /** Language codes the add-on can speak. */
  addonLanguages: string[];
  voices: OwnVoice[];
  maxPerPerson: number;
}

export interface OwnVoiceInput {
  name: string;
  language: string;
  referenceText: string;
  consentText: string;
  /** 16 kHz mono WAV recordings. */
  sample: Blob;
  consent: Blob;
}

export interface ConnectionInfo {
  configured: boolean;
  kind: "gemini" | "openai";
  baseUrl: string;
  model: string;
  /** Whether a key is saved on the server. The key itself is never sent to the browser. */
  keySet: boolean;
  canEdit: boolean;
  /** What the server is using right now, e.g. "your-ai gemini". */
  active: string;
}

export interface ConnectionInput {
  kind: "gemini" | "openai";
  baseUrl: string;
  model: string;
  /** Empty = keep the key already saved. */
  apiKey: string;
}

export interface UsageRow {
  kind: string;
  model: string;
  used: number;
  /** The daily limit Google named, when it has named one. */
  limit: number | null;
  exhausted: boolean;
}

export interface LlmTestResult {
  ok: boolean;
  ms: number;
  model: string | null;
  error: string | null;
}

export interface AgentEvent {
  kind: "user" | "assistant" | "tool_call" | "tool_result" | "approval_request" | "approval_decision";
  text: string;
}

export interface AgentSnapshot {
  id: string;
  state: "idle" | "awaiting_approval";
  events: AgentEvent[];
  pending: AgentEvent | null;
}

export type ReviewGrade = "again" | "hard" | "good" | "easy";

export interface ReviewCard {
  id: string;
  lessonId: string;
  lessonTitle: string;
  front: string;
  back: string;
  pKnown: number;
  intervalDays: number;
  dueAt: number;
}

export interface MasterySummary {
  total: number;
  due: number;
  mastered: number;
  averagePKnown: number;
  lessons: { lessonId: string; title: string; cards: number; due: number; averagePKnown: number }[];
}

export interface AuthState {
  /** The server was started with PODCLASS_AUTH=required. */
  required: boolean;
  /** The signed-in person, or null. */
  user: { id: string; username: string; email?: string; createdAt?: number } | null;
  /** Browsers and devices currently signed in as this person (only /auth/me says). */
  sessions?: number;
}

export interface VivaQuestion {
  index: number;
  question: string;
  answered: boolean;
  /** 0-3, once answered. */
  score: number | null;
  answer: string;
  feedback: string;
  covered: string[];
  missed: string[];
  /** The rubric; the server only sends it once the question is answered. */
  keyPoints: string[];
}

export interface VivaExam {
  id: string;
  lessonId: string;
  title: string;
  questions: VivaQuestion[];
  total: number;
  maximum: number;
  answered: number;
  finished: boolean;
}

export interface SocraticTurn {
  role: "student" | "tutor";
  text: string;
}

export interface SocraticReply {
  question: string;
  hintLevel: number;
  understood: boolean;
  wrapUp: string;
}

export interface LiveCharacter {
  id: string;
  name: string;
  tagline: string;
}

export interface LiveTurnRecord {
  role: "student" | "character";
  text: string;
}

export interface LiveTurnInput {
  character: string;
  /** What the character speaks. */
  language: string;
  /** Explanations are written in this language (learn-a-language mode). */
  nativeLanguage: string;
  mode: "chat" | "language";
  level: "beginner" | "intermediate" | "advanced";
  history: LiveTurnRecord[];
  /** What the student just said; "" starts the call. */
  text: string;
  /** false: the server answers in text at once and the voice is asked for separately (liveSpeak). */
  speak?: boolean;
  /** A voice id chosen by the person ("" = the character's own). */
  voice?: string;
}

export interface LiveVoice {
  audioUrl: string | null;
  durationMs: number;
  note: string;
  ttsMs: number;
}

export interface LiveReply {
  say: string;
  explain: string;
  correction: string;
  /** null when this server could not speak the reply (text only). */
  audioUrl: string | null;
  durationMs: number;
  note: string;
  llmMs: number;
  ttsMs: number;
}

export interface ConceptNode {
  id: string;
  label: string;
  summary: string;
}

export interface ConceptEdge {
  from: string;
  to: string;
  label: string;
}

export interface ConceptMap {
  lessonId: string;
  title: string;
  nodes: ConceptNode[];
  edges: ConceptEdge[];
}

export type ClaimVerdict = "supported" | "contradicted" | "not_found" | "unchecked";

export interface ClaimResult {
  claim: string;
  verdict: ClaimVerdict;
  /** Word-for-word from the source and verified by the server; "" when none. */
  quote: string;
  note: string;
}

export interface ClaimCheck {
  claims: ClaimResult[];
  checkedAgainstSource: boolean;
}

/** What a read-only link shows: no ids, no voices, no account details. */
export interface SharedLesson {
  title: string;
  language: string;
  level: string;
  parts: { index: number; text: string; audioUrl: string | null }[];
}

export interface QuizQuestion {
  index: number;
  question: string;
  topic: string;
  options: string[];
  answered: boolean;
  /** -1 = skipped or out of time. Only once answered. */
  choice: number;
  /** The right option's position; -1 until answered. */
  correct: number;
  right: boolean;
  explanation: string;
}

export interface Quiz {
  id: string;
  lessonId: string;
  title: string;
  questions: QuizQuestion[];
  score: number;
  answered: number;
  finished: boolean;
}
