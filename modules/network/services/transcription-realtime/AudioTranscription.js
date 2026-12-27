import VAD from "transcription/vad";

export default class AudioTranscription {
  #options;
  #provider;
  #input;
  #vad;
  #ready = false;
  #closed = false;
  #pending = false;

  constructor(options) {
    this.#options = options;
  }

  get audioFormat() {
    return this.#options.provider.audioFormat;
  }

  start() {
    if (this.#closed) throw new Error("Transcription closed");
    if (this.#provider) return;
    const {
      provider: Provider,
      input: Input,
      vad,
      onReady,
      onTranscript,
      ...options
    } = this.#options;
    const format = this.audioFormat;
    this.#vad = vad ? new VAD(format.sampleRate, vad) : undefined;
    const provider = new Provider({
      ...options,
      onReady: () => {
        if (provider !== this.#provider || this.#ready) return;
        this.#ready = true;
        if (Input) {
          this.#input = new Input(format, (pcm) => {
            if (provider === this.#provider) this.write(pcm);
          });
          this.#input.start();
        }
        onReady?.call(this);
      },
      onTranscript: (text, partial, id) => {
        if (provider === this.#provider)
          onTranscript?.call(this, text, partial, id);
      },
      onError: (error) => {
        if (provider === this.#provider) this.#fail(error);
      },
    });
    this.#provider = provider;
    try {
      provider.start();
    } catch (error) {
      this.stop();
      throw error;
    }
  }

  write(pcm) {
    if (!this.#ready) throw new Error("Transcription not ready");
    const bytes = ArrayBuffer.isView(pcm)
      ? new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength)
      : new Uint8Array(pcm);
    if (!bytes.length || bytes.length & 1 || bytes.byteOffset & 1)
      throw new RangeError("Expected aligned PCM16 samples");
    try {
      // Keep VAD windows short even when feeding a prerecorded buffer.
      const size = this.#vad
        ? 2 * Math.ceil(this.audioFormat.sampleRate / 50)
        : bytes.length;
      for (let i = 0; i < bytes.length && this.#ready; i += size) {
        const part = bytes.subarray(i, i + size);
        this.#pending = true;
        this.#provider.write(part);
        if (
          this.#vad?.update(
            new Int16Array(part.buffer, part.byteOffset, part.length / 2),
          )
        )
          this.commit();
      }
    } catch (error) {
      this.#fail(error);
    }
  }

  commit() {
    if (!this.#pending) return;
    this.#pending = false;
    this.#vad?.reset();
    try {
      this.#options.onCommit?.call(this);
      this.#provider.commit();
    } catch (error) {
      this.#fail(error);
    }
  }

  stop() {
    const provider = this.#provider;
    this.#provider = undefined;
    this.#ready = false;
    this.#pending = false;
    this.#input?.close();
    this.#input = undefined;
    provider?.stop();
    provider?.close();
  }

  close() {
    this.#closed = true;
    this.stop();
  }

  #fail(error) {
    this.stop();
    if (!this.#options.onError) throw error;
    this.#options.onError.call(this, error);
  }
}
