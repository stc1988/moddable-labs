import WebSocket from "WebSocket";
import Timer from "timer";

// Keep queued audio in PCM until the WebSocket can accept another frame.
const highWater = 8192;
const maxFrames = 10;

export default class SocketProvider {
  constructor(options) {
    this.options = options;
    this.queue = [];
    // Retain at most 100 ms, so a manual commit can carry the final PCM.
    this.frame = new Uint8Array(this.constructor.audioFormat.sampleRate / 5);
    this.used = 0;
  }

  connect(url, header, prefix = "") {
    const { apiKey, onError } = this.options;
    if (!apiKey || /[\r\n]/.test(apiKey)) throw new Error("Invalid API key");
    const socket = new WebSocket({
      url,
      headers: new Map([[header, `${prefix}${apiKey}`]]),
    });
    this.socket = socket;
    socket.onopen = () => {
      if (!this.socket) return socket.close();
      try {
        this.opened?.();
      } catch (error) {
        onError(error);
      }
    };
    socket.onmessage = ({ data }) => {
      if (!this.socket) return;
      try {
        this.receive(JSON.parse(data));
      } catch (error) {
        onError(error);
      }
    };
    socket.onerror = () => onError(new Error("Transcription WebSocket failed"));
    socket.onclose = ({ code, reason }) => {
      if (this.socket)
        onError(new Error(`WebSocket closed (${code}) ${reason ?? ""}`));
    };
  }

  send(message) {
    this.socket.send(JSON.stringify(message));
  }

  write(bytes) {
    let offset = 0;
    while (offset < bytes.length) {
      if (this.used === this.frame.length) this.flush(false);
      const count = Math.min(
        this.frame.length - this.used,
        bytes.length - offset,
      );
      this.frame.set(bytes.subarray(offset, offset + count), this.used);
      offset += count;
      this.used += count;
    }
  }

  flush(commit) {
    if (!this.used) return;
    const pcm = this.frame.subarray(0, this.used);
    if (!this.queue.length && this.socket.bufferedAmount < highWater) {
      this.sendAudio(pcm.toBase64(), commit);
    } else {
      if (this.queue.length >= maxFrames)
        throw new Error(
          `Transcription upload stalled: ${maxFrames} PCM frames queued, ${this.socket.bufferedAmount} WebSocket bytes pending`,
        );
      this.queue.push({ pcm: pcm.slice(), commit });
      this.retry ??= Timer.repeat(() => {
        try {
          this.drain();
        } catch (error) {
          this.options.onError(error);
        }
      }, 20);
    }
    this.used = 0;
  }

  drain() {
    while (this.queue.length && this.socket.bufferedAmount < highWater) {
      const { pcm, commit } = this.queue.shift();
      this.sendAudio(pcm.toBase64(), commit);
    }
    if (!this.queue.length) this.cancelRetry();
  }

  cancelRetry() {
    if (this.retry !== undefined) Timer.clear(this.retry);
    this.retry = undefined;
  }

  commit() {
    this.flush(true);
  }

  stop() {
    this.cancelRetry();
    this.queue.length = 0;
    this.used = 0;
  }

  close() {
    const socket = this.socket;
    this.socket = undefined;
    socket?.close();
  }
}
