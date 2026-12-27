import SocketProvider from "transcription/socket";

// https://elevenlabs.io/docs/api-reference/speech-to-text/v-1-speech-to-text-realtime
export default class ElevenLabs extends SocketProvider {
  static audioFormat = Object.freeze({
    sampleRate: 16000,
    channels: 1,
    bitsPerSample: 16,
  });

  start() {
    const { language, model = "scribe_v2_realtime" } = this.options;
    let url = `wss://api.elevenlabs.io/v1/speech-to-text/realtime?model_id=${encodeURIComponent(model)}&audio_format=pcm_16000&commit_strategy=manual`;
    if (language) url += `&language_code=${encodeURIComponent(language)}`;
    this.connect(url, "xi-api-key");
  }

  sendAudio(audio, commit) {
    this.send({
      message_type: "input_audio_chunk",
      audio_base_64: audio,
      sample_rate: ElevenLabs.audioFormat.sampleRate,
      commit,
    });
  }

  receive(event) {
    const { onReady, onTranscript, onError } = this.options;
    switch (event.message_type) {
      case "session_started":
        onReady();
        break;
      case "partial_transcript":
        onTranscript(event.text, true);
        break;
      case "committed_transcript":
        onTranscript(event.text, false);
        break;
      default:
        if (event.error || event.message_type?.endsWith("error"))
          onError(
            new Error(event.error ?? event.message ?? event.message_type),
          );
    }
  }
}
