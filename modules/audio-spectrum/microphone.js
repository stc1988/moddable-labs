import AudioIn from "embedded:io/audio/in";
import SpectrumAnalyzer from "audio-spectrum/analyzer";

export default class AudioSpectrum {
  #analyzer;
  #input;
  #readBuffer = new Uint8Array(2048);
  #samples = new Uint8Array(1024);
  #frame = new Uint8Array(1024);
  #filled = 0;
  #ready = false;
  #running = false;

  constructor(options = {}) {
    this.#analyzer = new SpectrumAnalyzer(options);
    const owner = this;
    this.#input = new AudioIn({
      sampleRate: 24000,
      bitsPerSample: 16,
      channels: 1,
      onReadable(size) {
        if (!owner.#running) return;
        size -= size % 2;
        if (!size) return;
        if (owner.#readBuffer.length < size)
          owner.#readBuffer = new Uint8Array(size);
        const bytes = owner.#readBuffer.subarray(0, size);
        // ESP32 applies DC correction per read. Read the notification once,
        // then split the resulting PCM without adding corrections at FFT edges.
        this.read(bytes);
        let offset = 0;
        while (offset < size) {
          const count = Math.min(size - offset, 1024 - owner.#filled);
          owner.#samples.set(bytes.subarray(offset, offset + count), owner.#filled);
          owner.#filled += count;
          offset += count;
          if (owner.#filled === 1024) {
            owner.#frame.set(owner.#samples);
            owner.#filled = 0;
            owner.#ready = true;
          }
        }
      },
    });
  }

  start() {
    this.#checkOpen();
    if (this.#running) return;
    this.#running = true;
    try {
      this.#input.start();
    } catch (error) {
      this.#running = false;
      throw error;
    }
  }

  stop() {
    this.#checkOpen();
    if (this.#running) this.#input.stop();
    this.#running = false;
    this.#filled = 0;
    this.#ready = false;
    this.#analyzer.reset();
  }

  sample(elapsed = 33) {
    this.#checkOpen();
    if (this.#ready) {
      this.#analyzer.analyze(this.#frame.buffer);
      this.#ready = false;
    }
    return this.#analyzer.sample(elapsed);
  }

  get levels() {
    this.#checkOpen();
    return this.#analyzer.levels;
  }

  close() {
    const input = this.#input;
    this.#input = undefined;
    this.#running = false;
    this.#ready = false;
    input?.close();
  }

  #checkOpen() {
    if (!this.#input) throw new Error("audio spectrum is closed");
  }

  static {
    AudioSpectrum.prototype[Symbol.dispose] = AudioSpectrum.prototype.close;
  }
}
