import openai from "openai";
import elevenlabs from "elevenlabs";
import Resource from "Resource";
import { createMultipart } from "multipart";

function check(value, message) {
  if (!value) throw new Error(message);
}

let response;
let request;
let closed;
class MockClient {
  constructor({ host }) {
    this.host = host;
    closed = false;
  }
  close() {
    closed = true;
  }
  request(options) {
    if (response instanceof Error) return options.onDone(response);
    const { headers, onWritable, onReadable, onDone } = options;
    const data = new Uint8Array(headers.get("content-length"));
    let offset = 0;
    while (offset < data.length) {
      let remaining = 7;
      const start = offset;
      onWritable.call(
        {
          write(chunk) {
            check(chunk.length <= remaining, "write exceeds capacity");
            data.set(chunk, offset);
            offset += chunk.length;
            remaining -= chunk.length;
            return remaining;
          },
        },
        remaining,
      );
      check(offset > start, "stalled upload");
    }
    request = {
      ...options,
      host: this.host,
      body: String.fromArrayBuffer(data.buffer),
    };
    options.onHeaders(response.status, new Map(), "test");
    const bytes = ArrayBuffer.fromString(response.body);
    for (let i = 0; i < bytes.byteLength; i++)
      onReadable.call({ read: () => bytes.slice(i, i + 1) }, 1);
    onDone();
  }
}

globalThis.device = { network: { https: { client: { io: MockClient } } } };
const audio = Uint8Array.of(65, 66, 67, 68).subarray(1, 3);
const options = { apiKey: "test", audio };
response = { status: 200, body: '{"text":"音声","words":[1]}' };
check((await openai(options)) === "音声" && closed, "text response");
check(
  request.host === "api.openai.com" &&
    request.path === "/v1/audio/transcriptions",
  "OpenAI URL",
);
check(request.headers.get("Authorization") === "Bearer test", "OpenAI key");
check(
  !request.body.includes("language") &&
    request.body.includes('name="model"\r\n\r\ngpt-transcribe'),
  "OpenAI fields",
);
const boundary = request.headers.get("content-type").split("=")[1];
check(
  request.body.endsWith(`audio/wav\r\n\r\nBC\r\n--${boundary}--\r\n`),
  "file bytes",
);

function hasField(name, value) {
  return request.body.includes(`name="${name}"\r\n\r\n${value}\r\n`);
}

await openai({ ...options, language: "ja" });
check(
  hasField("languages[]", "ja") && !request.body.includes('name="language"'),
  "single language",
);
await openai({
  ...options,
  languages: ["ja", "en"],
  keywords: ["XS", "音声"],
  prompt: "技術の話",
});
check(
  hasField("languages[]", "ja") && hasField("languages[]", "en"),
  "language list",
);
check(
  hasField("keywords[]", "XS") && hasField("keywords[]", "音声"),
  "keyword list",
);
check(hasField("prompt", "技術の話"), "prompt");
await openai({ ...options, model: "whisper-1", language: "ja" });
check(
  hasField("language", "ja") && !request.body.includes("languages[]"),
  "legacy language",
);

await elevenlabs({
  ...options,
  tagAudioEvents: true,
  timestampsGranularity: "word",
});
check(
  hasField("tag_audio_events", "true") &&
    hasField("timestamps_granularity", "word"),
  "timestamp options",
);
const raw = await elevenlabs({
  ...options,
  language: "ja",
  raw: true,
  filename: "音.mp3",
  mimeType: "audio/mpeg",
});
check(
  hasField("tag_audio_events", "false") &&
    hasField("timestamps_granularity", "none"),
  "compact defaults",
);
check(raw.words[0] === 1 && closed, "raw response");
check(
  request.host === "api.elevenlabs.io" && request.path === "/v1/speech-to-text",
  "ElevenLabs URL",
);
check(request.headers.get("xi-api-key") === "test", "ElevenLabs key");
for (const expected of [
  'name="language_code"\r\n\r\nja',
  'name="model_id"\r\n\r\nscribe_v2',
  'filename="音.mp3"\r\nContent-Type: audio/mpeg',
])
  check(request.body.includes(expected), expected);

for (const [status, body, detail] of [
  [401, '{"error":"key"}', "key"],
  [422, '{"detail":"audio"}', "audio"],
  [502, "gateway", "gateway"],
  [200, "invalid"],
]) {
  response = { status, body };
  let failure;
  try {
    await openai(options);
  } catch (error) {
    failure = error;
  }
  check(
    status === 200
      ? failure instanceof SyntaxError
      : failure?.status === status && failure.detail === detail,
    "response error",
  );
}

response = new Error("offline");
let networkError;
try {
  await elevenlabs(options);
} catch (error) {
  networkError = error;
}
check(networkError?.cause === response, "network failure");

const resource = new Resource("speech1.wav");
const form = createMultipart(
  {},
  { name: "file", filename: "speech.wav", type: "audio/wav", data: resource },
);
let total = 0;
let shared = 0;
while (total < form.contentLength) {
  const start = total;
  form.onWritable.call(
    {
      write(chunk) {
        if (chunk.buffer === resource) shared += chunk.byteLength;
        total += chunk.byteLength;
        return 0;
      },
    },
    1024,
  );
  check(total > start, "stalled Resource upload");
}
check(shared === resource.byteLength, "Resource copied");
trace(`PASS: ${shared} audio bytes sent as views\n`);
