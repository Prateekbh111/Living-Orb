// AudioWorkletProcessor: downsamples mic (AudioContext rate) → 16kHz mono,
// converts Float32 → Int16 little-endian, posts ArrayBuffer chunks to main.
class PCMRecorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = 16000;
    this.inRate = sampleRate;
    this.ratio = this.inRate / this.targetRate;
    this.buf = [];
    this.acc = 0;
    this.chunkFrames = 1600; // 100ms at 16kHz
  }

  process(inputs) {
    const ch = inputs[0]?.[0];
    if (!ch) return true;
    // downsample by simple stride averaging
    for (let i = 0; i < ch.length; i += this.ratio) {
      const idx = Math.floor(i);
      let s = ch[idx];
      const next = ch[idx + 1];
      if (next !== undefined) {
        const frac = i - idx;
        s = s * (1 - frac) + next * frac;
      }
      // clamp + Int16
      const v = Math.max(-1, Math.min(1, s));
      this.buf.push(v < 0 ? v * 0x8000 : v * 0x7fff);
      if (this.buf.length >= this.chunkFrames) {
        const out = new Int16Array(this.buf.length);
        for (let j = 0; j < this.buf.length; j++) out[j] = this.buf[j] | 0;
        this.port.postMessage(out.buffer, [out.buffer]);
        this.buf = [];
      }
    }
    return true;
  }
}

registerProcessor("pcm-recorder", PCMRecorder);
