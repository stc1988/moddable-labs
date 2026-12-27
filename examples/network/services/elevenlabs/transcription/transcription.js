import { postMultipart } from "multipart";
import { parseTranscript } from "api-error";

// API specification: https://elevenlabs.io/docs/api-reference/speech-to-text/convert

export default async function transcription(options) {
  const {
    apiKey,
    audio,
    language,
    raw,
    filename = "speech.wav",
    mimeType = "audio/wav",
  } = options;
  const model = options.model ?? "scribe_v2";
  if (!apiKey || apiKey === "YOUR-API-KEY" || /[\r\n]/.test(apiKey))
    throw new TypeError("Set a valid ElevenLabs api_key");

  const response = await postMultipart({
    host: "api.elevenlabs.io",
    path: "/v1/speech-to-text",
    headers: [["xi-api-key", apiKey]],
    fields: {
      model_id: model,
      language_code: language,
      tag_audio_events: options.tagAudioEvents ?? false,
      timestamps_granularity: options.timestampsGranularity ?? "none",
    },
    file: { name: "file", filename, type: mimeType, data: audio },
  });
  return parseTranscript("ElevenLabs", response, raw);
}
