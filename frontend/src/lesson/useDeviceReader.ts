import { useCallback, useEffect, useRef, useState } from "react";
import type { Segment } from "../api/types";
import { browserSynth, deviceCanSpeak, speakTurn, type SynthLike } from "../podcast/deviceVoice";

export interface DeviceReader {
  /** Whether this device has a voice for the lesson's language (or cannot tell). */
  canSpeak: boolean;
  /** The part being read now, or null. */
  reading: number | null;
  /** Reads this part and then the ones after it. */
  readFrom: (index: number) => void;
  stop: () => void;
}

/**
 * Reads a lesson's text aloud with the browser's own voice. This is the fallback for parts the server could not voice
 * (for example when the free cloud voice has used up its daily quota), so a student is never left with text only.
 */
export function useDeviceReader(segments: Segment[], language: string, synth: SynthLike | null = browserSynth()): DeviceReader {
  const [reading, setReading] = useState<number | null>(null);
  const run = useRef(0);
  const cancel = useRef<(() => void) | null>(null);
  const stop = useCallback(() => {
    run.current += 1;
    cancel.current?.();
    cancel.current = null;
    setReading(null);
  }, []);
  const readFrom = useCallback((index: number) => {
    if (synth === null) return;
    run.current += 1;
    const mine = run.current;
    cancel.current?.();
    const queue = segments.filter((s) => s.index >= index && s.spoken_text.trim() !== "");
    void (async () => {
      for (const s of queue) {
        if (run.current !== mine) return;
        setReading(s.index);
        const turn = speakTurn(synth, s.spoken_text, language, "presenter", 1);
        cancel.current = turn.cancel;
        await turn.done;
      }
      if (run.current === mine) { cancel.current = null; setReading(null); }
    })();
  }, [segments, language, synth]);
  useEffect(() => stop, [stop]);
  return { canSpeak: deviceCanSpeak(synth, language), reading, readFrom, stop };
}
