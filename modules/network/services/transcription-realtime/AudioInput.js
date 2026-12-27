import AudioIn from "embedded:io/audio/in";

export default class AudioInput {
  constructor(format, write) {
    this.input = new AudioIn({
      ...format,
      onReadable(size) {
        write(this.read(size));
      },
    });
  }

  start() {
    this.input.start();
  }

  close() {
    this.input.close();
  }
}
