import ChatAudioIO from "ChatAudioIO";
import config from "mc/config";

const chat = new ChatAudioIO({
  specifier: "googleGeminiLiveTranscription",
  onStateChanged(state) {
    trace(`State: ${ChatAudioIO.states[state]} ${this.error ?? ""}\n`);
  },
});
if (config.geminiAPIKey) chat.connect();
