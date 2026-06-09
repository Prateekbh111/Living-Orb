// Captures mono float32 audio from input, downsamples to 16kHz int16 PCM,
// posts ArrayBuffer chunks to main thread.

class PCMRecorder extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.targetRate = 16000;
    this.inputRate = sampleRate; // AudioWorklet global
    this.ratio = this.inputRate / this.targetRate;
    this.acc = [];
    this.accLen = 0;
    this.flushSamples = Math.floor(this.targetRate * 0.05); // 50ms
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const ch = input[0];
    if (!ch) return true;

    // Resample: pick every `ratio` sample
    const outLen = Math.floor(ch.length / this.ratio);
    const out = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) out[i] = ch[Math.floor(i * this.ratio)];

    this.acc.push(out);
    this.accLen += outLen;

    if (this.accLen >= this.flushSamples) {
      const merged = new Float32Array(this.accLen);
      let off = 0;
      for (const a of this.acc) {
        merged.set(a, off);
        off += a.length;
      }
      this.acc = [];
      this.accLen = 0;

      const pcm = new Int16Array(merged.length);
      for (let i = 0; i < merged.length; i++) {
        let s = Math.max(-1, Math.min(1, merged[i]));
        pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      this.port.postMessage(pcm.buffer, [pcm.buffer]);
    }
    return true;
  }
}

registerProcessor("pcm-recorder", PCMRecorder);
