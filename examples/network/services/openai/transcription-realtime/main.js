import AudioTranscription from "AudioTranscription";
import config from "mc/config";
import AudioInput from "transcription/input";
import OpenAI from "transcription/openai";

if (!config.api_key) {
  trace("Set api_key to start microphone transcription.\n");
} else {
  const stt = new AudioTranscription({
    provider: OpenAI,
    input: AudioInput,
    apiKey: config.api_key,
    language: "ja",
    vad: true,
    onReady() {
      trace("Listening...\n");
    },
    onTranscript(text, partial) {
      trace(`${partial ? "Partial" : "Final"}: ${text}\n`);
    },
    onError(error) {
      trace(`${error.message}\n`);
    },
  });
  stt.start();
}
