import config from "mc/config";
import transcription from "transcription";
import Resource from "Resource";

const apiKey = config.api_key;

if (!apiKey || apiKey === "YOUR-API-KEY") {
  trace("Set api_key to run the transcription example.\n");
} else {
  try {
    const audio = new Resource("speech2.wav");
    const audioTranscription = await transcription({
      apiKey,
      audio,
      language: "ja",
    });
    trace(`${audioTranscription}\n`);
  } catch (error) {
    trace(`${error.name}: ${error.message}\n`);
    if (error.detail != null) trace(`${JSON.stringify(error.detail)}\n`);
  }
}
