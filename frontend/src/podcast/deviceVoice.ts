import type { HostRole } from "../api/types";

/** The part of speechSynthesis the player uses (so tests can supply a fake). */
export interface SynthLike {
  speak(u: SpeechSynthesisUtterance): void;
  cancel(): void;
  getVoices(): SpeechSynthesisVoice[];
}

export function browserSynth(): SynthLike | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") return null;
  return window.speechSynthesis;
}

/** BCP-47 start of the language to ask the device for (Hinglish is read by a Hindi voice, Egyptian Arabic by Arabic). */
export function deviceLang(code: string): string {
  if (code === "hinglish") return "hi";
  if (code === "ar-eg") return "ar";
  return code;
}

const ROLE_INDEX: Record<HostRole, number> = { presenter: 0, expert: 1, student: 2 };
const ROLE_PITCH: Record<HostRole, number> = { presenter: 1.05, expert: 0.85, student: 1.2 };

/** Device voices for a language, best first (local ones answer at once; online ones can lag a little). */
export function voicesFor(synth: SynthLike, language: string): SpeechSynthesisVoice[] {
  const want = deviceLang(language).toLowerCase();
  return synth
    .getVoices()
    .filter((v) => v.lang.toLowerCase() === want || v.lang.toLowerCase().startsWith(`${want}-`) || v.lang.toLowerCase().startsWith(`${want}_`))
    .sort((a, b) => Number(b.localService) - Number(a.localService));
}

/** True when this device can read the language aloud. */
export function deviceCanSpeak(synth: SynthLike | null, language: string): boolean {
  if (synth === null) return false;
  const voices = synth.getVoices();
  // Some browsers fill the list late: with no list at all we still try (the browser picks a voice for the language tag).
  return voices.length === 0 || voicesFor(synth, language).length > 0;
}

/** Speaks one turn. Each host gets a different voice when the device has several, and a different pitch always. Resolves when done. */
export function speakTurn(synth: SynthLike, text: string, language: string, role: HostRole, rate: number): { done: Promise<void>; cancel: () => void } {
  let finished: () => void = () => undefined;
  const done = new Promise<void>((resolve) => { finished = resolve; });
  const u = new SpeechSynthesisUtterance(text);
  u.lang = deviceLang(language);
  const voices = voicesFor(synth, language);
  if (voices.length > 0) u.voice = voices[ROLE_INDEX[role] % voices.length] ?? null;
  u.pitch = ROLE_PITCH[role];
  u.rate = rate;
  u.onend = () => finished();
  u.onerror = () => finished();
  synth.speak(u);
  return { done, cancel: () => { u.onend = null; u.onerror = null; synth.cancel(); finished(); } };
}
