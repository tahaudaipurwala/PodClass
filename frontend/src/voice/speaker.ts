/** Plays the character's replies and reports how loud they are right now, to move the mouth. */
export interface Speaker {
  /** Plays a sound; resolves when it ends, is stopped, or fails (never rejects). */
  play(url: string): Promise<void>;
  /** Optional: read text with the device's own voice when the server's voice is slow or unavailable. Resolves when done. */
  speakText?(text: string, language: string): Promise<void>;
  stop(): void;
  /** Loudness 0..1 of what is playing now (0 when silent). */
  level(): number;
  /** How much of the current reply has been heard, 0..1 (to keep the memory honest after an interruption). */
  progress?(): number;
}

type AudioContextLike = {
  createMediaElementSource(el: HTMLMediaElement): { connect(n: unknown): void };
  createAnalyser(): { fftSize: number; getByteTimeDomainData(a: Uint8Array): void; connect(n: unknown): void };
  destination: unknown;
  resume(): Promise<void>;
};

/** The browser's speaker: an <audio> element read through an analyser (real loudness, not a guess). */
export function createBrowserSpeaker(): Speaker {
  const element = new Audio();
  let analyser: ReturnType<AudioContextLike["createAnalyser"]> | null = null;
  let buffer: Uint8Array | null = null;
  let finish: (() => void) | null = null;
  let started = 0;
  let spokenFraction = 0;
  let wired = false;

  function wire() {
    if (wired) return;
    wired = true;
    try {
      const Ctor = (window as unknown as { AudioContext?: new () => AudioContextLike }).AudioContext;
      if (!Ctor) return;
      const context = new Ctor();
      const source = context.createMediaElementSource(element);
      analyser = context.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      analyser.connect(context.destination);
      buffer = new Uint8Array(512);
      void context.resume().catch(() => undefined);
    } catch {
      analyser = null; // keep playing without a loudness reading
    }
  }

  function done() {
    const f = finish;
    finish = null;
    f?.();
  }
  element.addEventListener("ended", done);
  element.addEventListener("error", done);

  return {
    play(url) {
      done();
      wire();
      return new Promise<void>((resolve) => {
        finish = resolve;
        started = Date.now();
        element.src = url;
        element.play().catch(done); // autoplay refused or the file is missing
      });
    },
    speakText(text, language) {
      done();
      const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
      if (!synth || typeof SpeechSynthesisUtterance === "undefined") return Promise.resolve();
      return new Promise<void>((resolve) => {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = language;
        started = Date.now();
        finish = resolve;
        spokenFraction = 0;
        u.onboundary = (ev) => { spokenFraction = text.length > 0 ? Math.min(1, ev.charIndex / text.length) : 0; };
        u.onend = () => { spokenFraction = 1; done(); };
        u.onerror = done;
        synth.cancel();
        synth.speak(u);
      });
    },
    progress() {
      if (spokenFraction > 0) return spokenFraction;
      return element.duration > 0 && Number.isFinite(element.duration) ? Math.min(1, element.currentTime / element.duration) : 0;
    },
    stop() {
      element.pause();
      try { window.speechSynthesis?.cancel(); } catch { /* no device voice */ }
      done();
    },
    level() {
      if (finish === null) return 0;
      if (analyser && buffer) {
        analyser.getByteTimeDomainData(buffer);
        let sum = 0;
        for (let i = 0; i < buffer.length; i++) {
          const v = (buffer[i]! - 128) / 128;
          sum += v * v;
        }
        return Math.min(1, Math.sqrt(sum / buffer.length) * 3);
      }
      // No analyser in this browser: a gentle talking rhythm, still only while sound is playing.
      return 0.35 + 0.3 * Math.abs(Math.sin((Date.now() - started) / 110));
    },
  };
}
