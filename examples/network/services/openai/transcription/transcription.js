import { postMultipart } from "multipart";
import { parseTranscript } from "api-error";

// API specification: https://developers.openai.com/api/docs/guides/speech-to-text

export default async function transcription(options) {
  const {
    apiKey,
    audio,
    language,
    raw,
    filename = "speech.wav",
    mimeType = "audio/wav",
  } = options;
  const model = options.model ?? "gpt-transcribe";
  if (!apiKey || apiKey === "YOUR-API-KEY" || /[\r\n]/.test(apiKey))
    throw new TypeError("Set a valid OpenAI api_key");

  const { languages, keywords, prompt } = options;
  const fields = { model, prompt };
  if (model === "gpt-transcribe") {
    if (languages != null && language != null)
      throw new TypeError("Specify either language or languages");
    const codes = languages ?? (language == null ? [] : [language]);
    if (
      !Array.isArray(codes) ||
      codes.some((code) => typeof code !== "string" || !/^[a-z]{2}$/.test(code))
    )
      throw new TypeError("Expected an array of ISO 639-1 language codes");
    if (
      keywords != null &&
      (!Array.isArray(keywords) ||
        keywords.some(
          (word) => typeof word !== "string" || /[<>\r\n]/.test(word),
        ))
    )
      throw new TypeError("Expected single-line keywords without < or >");
    fields.languages = codes;
    fields.keywords = keywords;
  } else {
    if (languages != null || keywords != null)
      throw new TypeError("languages and keywords require gpt-transcribe");
    fields.language = language;
  }

  const response = await postMultipart({
    host: "api.openai.com",
    path: "/v1/audio/transcriptions",
    headers: [["Authorization", `Bearer ${apiKey}`]],
    fields,
    file: { name: "file", filename, type: mimeType, data: audio },
  });
  return parseTranscript("OpenAI", response, raw);
}
