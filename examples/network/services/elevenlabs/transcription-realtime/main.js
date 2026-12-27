import AudioTranscription from "AudioTranscription";
import config from "mc/config";
import ElevenLabs from "transcription/elevenlabs";
import AudioInput from "transcription/input";

if (!config.api_key) {
  trace("Set api_key to start microphone transcription.\n");
} else {
  const stt = new AudioTranscription({
    provider: ElevenLabs,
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
