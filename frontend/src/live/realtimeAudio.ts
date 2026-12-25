/**
 * Browser audio for the streaming call: microphone capture (AudioWorklet -> PCM16 16 kHz frames) and gapless
 * playback of the character's PCM16 24 kHz chunks on one AudioContext clock. Both sides expose an AnalyserNode
 * level so the orb and the character's mouth follow the REAL audio.
 */
export interface AudioIO {
  /** Opens the microphone. Rejects if there is none or permission is refused (the call can still run by typing). */
  startMic(onFrame: (pcm16: ArrayBuffer) => void): Promise<void>;
  /** Mute = the track is switched off (no audio leaves the device). Nothing else changes. */
  setMicEnabled(on: boolean): void;
  /** Queue a chunk of PCM16 mono 24 kHz. Chunks are chained so there is no gap or click between them. */
  play(pcm16: ArrayBuffer): void;
  /** Stop everything queued, right now. Returns how much was heard and how much had been queued (seconds). */
  flush(): { playedSec: number; queuedSec: number };
  /** True while queued audio has not finished playing. */
  isPlaying(): boolean;
  micLevel(): number;
  outLevel(): number;
  /** Resume a suspended context. Must be called from a click (browsers' autoplay rule). */
  resume(): Promise<void>;
  close(): void;
}

const OUT_RATE = 24000;

export function createBrowserAudio(): AudioIO {
  const Ctor: typeof AudioContext | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) throw new Error("This browser cannot play live audio.");
  const ctx = new Ctor({ latencyHint: "interactive" });
  const outAnalyser = ctx.createAnalyser();
  outAnalyser.fftSize = 512;
  outAnalyser.connect(ctx.destination);
  const micAnalyser = ctx.createAnalyser();
  micAnalyser.fftSize = 512;
  const buf = new Float32Array(512);
  const level = (a: AnalyserNode): number => {
    a.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += v * v;
    return Math.min(1, Math.sqrt(sum / buf.length) * 4);
  };

  let stream: MediaStream | null = null;
  let node: AudioWorkletNode | null = null;
  const sources = new Set<AudioBufferSourceNode>();
  let nextAt = 0; // when the next chunk should start (ctx time)
  let turnStart = 0; // when the first chunk of the current answer started
  let queued = 0; // seconds queued for the current answer

  return {
    async startMic(onFrame) {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      await ctx.audioWorklet.addModule("/worklets/pcm-capture.js");
      const src = ctx.createMediaStreamSource(stream);
      node = new AudioWorkletNode(ctx, "pcm-capture", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
      node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => onFrame(e.data);
      const silent = ctx.createGain(); // the worklet must be connected to run; this keeps it inaudible
      silent.gain.value = 0;
      src.connect(micAnalyser);
      src.connect(node);
      node.connect(silent).connect(ctx.destination);
    },
    setMicEnabled(on) {
      stream?.getAudioTracks().forEach((t) => { t.enabled = on; });
    },
    play(pcm16) {
      const ints = new Int16Array(pcm16.slice(0, pcm16.byteLength & ~1));
      if (ints.length === 0) return;
      const b = ctx.createBuffer(1, ints.length, OUT_RATE);
      const ch = b.getChannelData(0);
      for (let i = 0; i < ints.length; i++) ch[i] = (ints[i] ?? 0) / 32768;
      const s = ctx.createBufferSource();
      s.buffer = b;
      s.connect(outAnalyser);
      const now = ctx.currentTime;
      if (sources.size === 0) {
        turnStart = now + 0.03; // a tiny cushion so the first chunk does not start late and stutter
        queued = 0;
        nextAt = turnStart;
      } else if (nextAt < now) {
        nextAt = now; // the network fell behind: resume at once (a brief gap is better than a growing delay)
      }
      s.start(nextAt);
      nextAt += b.duration;
      queued += b.duration;
      sources.add(s);
      s.onended = () => { sources.delete(s); };
    },
    flush() {
      const playedSec = Math.max(0, Math.min(queued, ctx.currentTime - turnStart));
      const q = queued;
      for (const s of sources) { try { s.onended = null; s.stop(); } catch { /* already finished */ } s.disconnect(); }
      sources.clear();
      nextAt = 0;
      queued = 0;
      return { playedSec, queuedSec: q };
    },
    isPlaying: () => sources.size > 0,
    micLevel: () => level(micAnalyser),
    outLevel: () => (sources.size > 0 ? level(outAnalyser) : 0),
    resume: async () => { if (ctx.state === "suspended") await ctx.resume(); },
    close() {
      for (const s of sources) { try { s.stop(); } catch { /* done */ } }
      sources.clear();
      node?.disconnect();
      stream?.getTracks().forEach((t) => t.stop());
      void ctx.close();
    },
  };
}
