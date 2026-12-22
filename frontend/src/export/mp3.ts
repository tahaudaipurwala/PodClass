import { parseWav } from "./wav";

/**
 * Turns a PodClass WAV into an MP3 (128 kbps) inside the browser, so no encoder has to be installed on the server.
 * The encoder (@breezystack/lamejs, LGPL-3.0) is loaded only when this is used. Speech only; mixed to mono if stereo.
 */
export async function wavToMp3(wavBytes: Uint8Array, onProgress?: (fraction: number) => void): Promise<Uint8Array> {
  const wav = parseWav(wavBytes);
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  let mono = wav.samples;
  if (wav.channels === 2) {
    mono = new Int16Array(wav.samples.length / 2);
    for (let i = 0; i < mono.length; i++) mono[i] = (wav.samples[2 * i]! + wav.samples[2 * i + 1]!) >> 1;
  } else if (wav.channels !== 1) {
    throw new Error("Only mono or stereo audio can be converted.");
  }
  const encoder = new Mp3Encoder(1, wav.sampleRate, 128);
  const BLOCK = 1152;
  const chunks: Uint8Array[] = [];
  for (let at = 0, n = 0; at < mono.length; at += BLOCK, n++) {
    const out = encoder.encodeBuffer(mono.subarray(at, at + BLOCK));
    if (out.length > 0) chunks.push(new Uint8Array(out));
    if (n % 400 === 0) {
      onProgress?.(at / mono.length);
      await new Promise((r) => setTimeout(r, 0)); // let the page breathe
    }
  }
  const tail = encoder.flush();
  if (tail.length > 0) chunks.push(new Uint8Array(tail));
  onProgress?.(1);
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}
