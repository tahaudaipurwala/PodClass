// AudioWorklet: turns microphone audio (any sample rate) into 16 kHz mono PCM16 frames of 40 ms and posts them
// to the page. Runs on the audio thread, so it never stalls when the page is busy.
class PcmCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.pos = 0; // fractional read position in the incoming stream
    this.prev = 0;
    this.out = new Int16Array(640);
    this.n = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    // linear-interpolation resampler (voice only, so this is plenty). Index -1 means the last sample of the previous block.
    const at = (k) => (k < 0 ? this.prev : ch[k]);
    while (Math.floor(this.pos) + 1 < ch.length) {
      const i = Math.floor(this.pos);
      const f = this.pos - i;
      const x = at(i) * (1 - f) + at(i + 1) * f;
      const v = Math.max(-1, Math.min(1, x));
      this.out[this.n++] = v < 0 ? v * 0x8000 : v * 0x7fff;
      if (this.n === this.out.length) {
        const copy = this.out.slice().buffer;
        this.port.postMessage(copy, [copy]);
        this.n = 0;
      }
      this.pos += this.ratio;
    }
    this.pos -= ch.length;
    this.prev = ch[ch.length - 1];
    return true;
  }
}
registerProcessor("pcm-capture", PcmCapture);
