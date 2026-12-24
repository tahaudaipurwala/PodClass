/**
 * The browser's own speech recognition (Chrome, Edge, Safari, Android): words appear while the person is still
 * talking and nothing has to be uploaded to the PodClass server first. Note: Chrome sends the audio to Google's
 * speech service to do this. Where it does not exist (Firefox) the call records and uses the server instead.
 */
interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

function ctor(): (new () => RecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => RecognitionLike; webkitSpeechRecognition?: new () => RecognitionLike };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function browserRecognitionSupported(): boolean {
  return ctor() !== null;
}

const REGION: Record<string, string> = {
  en: "en-US", hi: "hi-IN", es: "es-ES", fr: "fr-FR", de: "de-DE", it: "it-IT", pt: "pt-BR", ja: "ja-JP", ko: "ko-KR",
  zh: "zh-CN", ar: "ar-SA", ru: "ru-RU", bn: "bn-IN", ta: "ta-IN", te: "te-IN", mr: "mr-IN", gu: "gu-IN", ur: "ur-PK", tr: "tr-TR",
};

export type ListenResult = { kind: "text"; text: string } | { kind: "silence" } | { kind: "error"; reason: string };

export interface BrowserListening {
  result: Promise<ListenResult>;
  /** Ends listening and uses what was heard so far. */
  stop(): void;
  /** Throws away what was heard and ends listening. */
  cancel(): void;
}

/** Listens for one utterance. Never rejects. */
export function listenOnce(language: string, onInterim: (text: string) => void): BrowserListening {
  const Recognition = ctor();
  if (!Recognition) return { result: Promise.resolve({ kind: "error", reason: "unsupported" }), stop: () => undefined, cancel: () => undefined };
  const rec = new Recognition();
  rec.lang = REGION[language] ?? language;
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  let heard = "";
  let cancelled = false;
  let settle: (r: ListenResult) => void = () => undefined;
  const result = new Promise<ListenResult>((resolve) => { settle = resolve; });
  let lastError = "";
  rec.onresult = (e) => {
    let text = "";
    for (let i = 0; i < e.results.length; i++) text += e.results[i]![0].transcript;
    heard = text.trim();
    if (heard) onInterim(heard);
  };
  rec.onerror = (e) => { lastError = e.error; };
  rec.onend = () => {
    if (cancelled) settle({ kind: "silence" });
    else if (heard) settle({ kind: "text", text: heard });
    else if (lastError && lastError !== "no-speech" && lastError !== "aborted") settle({ kind: "error", reason: lastError });
    else settle({ kind: "silence" });
  };
  try {
    rec.start();
  } catch {
    settle({ kind: "error", reason: "start-failed" });
  }
  return {
    result,
    stop: () => { try { rec.stop(); } catch { /* already ended */ } },
    cancel: () => { cancelled = true; try { rec.abort(); } catch { /* already ended */ } },
  };
}
