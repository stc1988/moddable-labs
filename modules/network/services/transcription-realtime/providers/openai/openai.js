import SocketProvider from "transcription/socket";

// https://developers.openai.com/api/docs/guides/realtime-transcription
export default class OpenAI extends SocketProvider {
  static audioFormat = Object.freeze({
    sampleRate: 24000,
    channels: 1,
    bitsPerSample: 16,
  });

  start() {
    this.partials = new Map();
    this.connect(
      "wss://api.openai.com/v1/realtime?intent=transcription",
      "Authorization",
      "Bearer ",
    );
  }

  opened() {
    const { language, model = "gpt-live-transcribe" } = this.options;
    this.send({
      type: "session.update",
      session: {
        type: "transcription",
        audio: {
          input: {
            format: { type: "audio/pcm", rate: OpenAI.audioFormat.sampleRate },
            transcription: { model, language },
            turn_detection: null,
          },
        },
      },
    });
  }

  sendAudio(audio, commit) {
    this.send({ type: "input_audio_buffer.append", audio });
    if (commit) this.send({ type: "input_audio_buffer.commit" });
  }

  receive(event) {
    const { onReady, onTranscript, onError } = this.options;
    const id = event.item_id;
    switch (event.type) {
      case "session.updated":
        onReady();
        break;
      case "conversation.item.input_audio_transcription.delta": {
        const partial = (this.partials.get(id) ?? "") + event.delta;
        this.partials.set(id, partial);
        onTranscript(partial, true, id);
        break;
      }
      case "conversation.item.input_audio_transcription.completed":
        this.partials.delete(id);
        onTranscript(event.transcript, false, id);
        break;
      case "conversation.item.input_audio_transcription.failed":
      case "error":
        onError(new Error(event.error?.message ?? event.type));
        break;
    }
  }
}
