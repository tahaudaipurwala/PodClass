import { useEffect, useRef } from "react";
import { EnergyVad } from "./vad";

export interface MicMonitorOptions {
  /** Open the microphone (true while a call is on). */
  active: boolean;
  /** Muted: the audio track is switched off (track.enabled = false). Nothing else about the call changes. */
  muted: boolean;
  onSpeechStart?: () => void;
  onSpeechEnd?: () => void;
  /** Make it harder to trigger (e.g. while the character is talking and the room may echo). */
  strict?: boolean;
}

/**
 * One microphone stream for the whole call. It gives a live level for the "You" badge and tells when the student
 * starts talking, so they can interrupt the character. It never records anything and sends nothing anywhere.
 * Echo cancellation is asked for so the character's own voice is not heard as the student (headphones are still best).
 */
export function useMicMonitor(options: MicMonitorOptions): { level: () => number } {
  const levelRef = useRef(0);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const cb = useRef(options);
  cb.current = options;

  useEffect(() => {
    if (!options.active || typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return;
    const Ctor: typeof AudioContext | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    let stopped = false;
    let frame = 0;
    let context: AudioContext | null = null;
    let stream: MediaStream | null = null;
    const vad = new EnergyVad();
    void navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
      .then((s) => {
        if (stopped) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        trackRef.current = s.getAudioTracks()[0] ?? null;
        if (trackRef.current) trackRef.current.enabled = !cb.current.muted;
        context = new Ctor();
        const source = context.createMediaStreamSource(s);
        const analyser = context.createAnalyser();
        analyser.fftSize = 1024;
        source.connect(analyser); // not connected to the speakers: no feedback
        const data = new Float32Array(analyser.fftSize);
        let prev = performance.now();
        const tick = (now: number) => {
          analyser.getFloatTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i]! * data[i]!;
          const rms = cb.current.muted ? 0 : Math.sqrt(sum / data.length);
          levelRef.current += (Math.min(1, rms * 5) - levelRef.current) * 0.35; // smooth
          const dt = Math.min(100, now - prev);
          prev = now;
          // strict mode asks for a louder voice for longer, so speaker echo does not cut the character off
          const event = cb.current.muted ? null : vad.feed(cb.current.strict ? rms / 1.8 : rms, dt);
          if (event === "start") cb.current.onSpeechStart?.();
          if (event === "end") cb.current.onSpeechEnd?.();
          frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      })
      .catch(() => undefined); // no microphone: typing still works
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((t) => t.stop());
      void context?.close().catch(() => undefined);
      trackRef.current = null;
      levelRef.current = 0;
    };
  }, [options.active]);

  useEffect(() => {
    if (trackRef.current) trackRef.current.enabled = !options.muted;
  }, [options.muted]);

  return { level: () => levelRef.current };
}
