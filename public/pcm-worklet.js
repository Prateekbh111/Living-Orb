// AudioWorkletProcessor: takes Float32 frames at the AudioContext's native rate
// (we force the input AudioContext to 16kHz, so no resampling needed here),
// converts Float32 → Int16 little-endian, posts ArrayBuffer chunks to main.
class PCMRecorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = [];
    this.chunkFrames = 1600; // 100ms at 16kHz
  }

  process(inputs) {
    const ch = inputs[0]?.[0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      const v = Math.max(-1, Math.min(1, ch[i]));
      this.buf.push(v < 0 ? v * 0x8000 : v * 0x7fff);
    }
    while (this.buf.length >= this.chunkFrames) {
      const slice = this.buf.splice(0, this.chunkFrames);
      const out = new Int16Array(this.chunkFrames);
      for (let j = 0; j < this.chunkFrames; j++) out[j] = slice[j] | 0;
      this.port.postMessage(out.buffer, [out.buffer]);
    }
    return true;
  }
}

registerProcessor("pcm-recorder", PCMRecorder);
