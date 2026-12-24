/**
 * Voice activity detection from loudness alone (no model file, no download, works offline).
 *
 * Feed it one loudness reading (root-mean-square, 0..1) per frame. It follows the room's background noise and
 * calls speech "started" after `startMs` of clearly louder sound and "ended" after `endMs` of quiet. Used to
 * (a) notice the student talking over the character (barge-in) and (b) show a live microphone level.
 * A trained model such as Silero is more accurate in noisy rooms; this is the lighter, dependency-free choice.
 */
export interface VadOptions {
  startMs?: number;
  endMs?: number;
  /** Never treat anything quieter than this as speech, however quiet the room. */
  minLevel?: number;
  /** How many times louder than the background counts as speech. */
  ratio?: number;
}

export class EnergyVad {
  private floor = 0.004;
  private loudFor = 0;
  private quietFor = 0;
  private speaking = false;
  private readonly startMs: number;
  private readonly endMs: number;
  private readonly minLevel: number;
  private readonly ratio: number;

  constructor(options: VadOptions = {}) {
    this.startMs = options.startMs ?? 200;
    this.endMs = options.endMs ?? 700;
    this.minLevel = options.minLevel ?? 0.02;
    this.ratio = options.ratio ?? 3;
  }

  get isSpeaking(): boolean {
    return this.speaking;
  }

  /** The loudness above which sound currently counts as speech. */
  get threshold(): number {
    return Math.max(this.minLevel, this.floor * this.ratio);
  }

  /** Returns "start" or "end" when the state changes, otherwise null. */
  feed(rms: number, dtMs: number): "start" | "end" | null {
    const loud = rms > this.threshold;
    if (!loud && !this.speaking) {
      // learn the background only from quiet frames, slowly
      this.floor += (rms - this.floor) * Math.min(1, dtMs / 1500);
    }
    if (loud) {
      this.loudFor += dtMs;
      this.quietFor = 0;
      if (!this.speaking && this.loudFor >= this.startMs) {
        this.speaking = true;
        return "start";
      }
    } else {
      this.quietFor += dtMs;
      this.loudFor = 0;
      if (this.speaking && this.quietFor >= this.endMs) {
        this.speaking = false;
        return "end";
      }
    }
    return null;
  }

  reset(): void {
    this.loudFor = 0;
    this.quietFor = 0;
    this.speaking = false;
  }
}
