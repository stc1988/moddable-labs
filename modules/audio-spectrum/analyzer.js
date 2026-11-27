import FFI from "mc/ffi";

// Fixed analysis format: 24 kHz, mono signed 16-bit PCM, 512 samples.
export default class SpectrumAnalyzer {
  #ffi = new FFI();
  #levels = new Float32Array(32);
  #values = new Float32Array(32);
  #gain = 0;
  #sensitivity;

  constructor({ sensitivityDb = 0 } = {}) {
    if (!Number.isFinite(sensitivityDb))
      throw new RangeError("invalid sensitivityDb");
    this.#sensitivity = sensitivityDb;
    this.#levels.fill(-80);
  }

  analyze(buffer) {
    if (!(buffer instanceof ArrayBuffer) || buffer.byteLength !== 1024)
      throw new RangeError("expected a 1024-byte PCM ArrayBuffer");
    const status = this.#ffi.spectrumAnalyze(buffer, this.#levels.buffer);
    if (status !== 0)
      throw new Error(`spectrum analysis failed (${status})`);
    return this.#levels;
  }

  sample(elapsed = 33) {
    if (!Number.isFinite(elapsed) || elapsed <= 0)
      throw new RangeError("invalid elapsed milliseconds");
    let strongest = -80;
    let compensatedPeak = -80;
    for (let i = 0; i < 32; i++) {
      strongest = Math.max(strongest, this.#levels[i]);
      if (this.#levels[i] > -65)
        compensatedPeak = Math.max(
          compensatedPeak,
          this.#levels[i] + (12 * i) / 31,
        );
    }
    const wantedGain =
      strongest > -55 ? Math.max(0, Math.min(24, -12 - compensatedPeak)) : 0;
    const weight =
      1 - (wantedGain > this.#gain ? 0.97 : 0.88) ** (elapsed / 33);
    this.#gain += (wantedGain - this.#gain) * weight;
    for (let i = 0; i < 32; i++) {
      // Apply sensitivity after AGC so AGC cannot cancel the device adjustment.
      const boosted =
        this.#levels[i] + this.#gain + (12 * i) / 31 + this.#sensitivity;
      this.#values[i] =
        this.#levels[i] <= -65
          ? 0
          : Math.max(0, Math.min(1, (boosted + 65) / 60));
    }
    return this.#values;
  }

  reset() {
    this.#gain = 0;
    this.#levels.fill(-80);
    this.#values.fill(0);
  }

  get levels() {
    return this.#levels;
  }
  get values() {
    return this.#values;
  }
  get gainDb() {
    return this.#gain;
  }
}
