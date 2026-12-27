import AudioTranscription from "AudioTranscription";
import MockSocket from "WebSocket";
import Timer from "timer";
import ElevenLabs from "transcription/elevenlabs";
import OpenAI from "transcription/openai";

function check(ok, label) {
  if (!ok) throw new Error(label);
}

let mic;
class Input {
  constructor(format, write) {
    mic = this;
    this.format = format;
    this.write = write;
  }
  start() {
    this.active = true;
  }
  close() {
    this.active = false;
  }
}

const results = [];
const options = {
  apiKey: "test",
  language: "ja",
  onTranscript(text, partial) {
    results.push([text, partial]);
  },
};
let failure;
const stt = new AudioTranscription({
  ...options,
  input: Input,
  provider: OpenAI,
  vad: true,
  onError(error) {
    failure = error;
  },
});
stt.start();
const ws = MockSocket.current;
ws.onopen();
check(
  !mic && ws.options.headers.get("Authorization") === "Bearer test",
  "ready gate",
);
const input = ws.messages.shift().session.audio.input;
check(
  input.format.rate === 24000 &&
    input.transcription.model === "gpt-live-transcribe" &&
    input.turn_detection === null,
  "session",
);
ws.receive({ type: "session.updated" });
check(mic.active && mic.format.sampleRate === 24000, "microphone");
mic.write(new Int16Array(12000));
check(
  !ws.messages.some((m) => m.type === "input_audio_buffer.commit"),
  "initial silence",
);
mic.write(new Int16Array(2400).fill(1000));
mic.write(new Int16Array(12000));
stt.commit();
check(
  ws.messages.length === 12 &&
    ws.messages.at(-1).type === "input_audio_buffer.commit",
  "one VAD commit",
);
const prefix = "conversation.item.input_audio_transcription.";
for (const [item_id, delta] of [
  ["a", "東"],
  ["b", "別"],
  ["a", "京"],
])
  ws.receive({ type: `${prefix}delta`, item_id, delta });
ws.receive({ type: `${prefix}completed`, item_id: "a", transcript: "東京。" });
check(
  results[2][0] === "東京" && results[2][1] && !results[3][1],
  "interleaved transcripts",
);
stt.stop();
check(!mic.active && ws.closed, "stop");
stt.start();
ws.receive({ type: "session.updated" });
check(!mic.active, "stale event");
const next = MockSocket.current;
next.onopen();
next.receive({ type: "session.updated" });
next.bufferedAmount = 32768;
for (let i = 1; i <= 7; i++) mic.write(new Int16Array(2400).fill(i));
stt.commit();
check(
  !failure && mic.active && next.messages.length === 1,
  "temporary congestion",
);
next.bufferedAmount = 0;
await new Promise((resolve) => Timer.set(resolve, 80));
check(
  next.messages.length === 9 &&
    next.messages.at(-1).type === "input_audio_buffer.commit",
  "resume and commit",
);
for (let i = 1; i <= 7; i++)
  check(Uint8Array.fromBase64(next.messages[i].audio)[0] === i, "PCM order");
next.bufferedAmount = 32768;
for (let i = 0; i < 12 && mic.active; i++) mic.write(new Int16Array(2400));
check(failure && !mic.active && next.closed, "overflow cleanup");
stt.close();

const eleven = new AudioTranscription({ ...options, provider: ElevenLabs });
eleven.start();
const socket = MockSocket.current;
socket.onopen();
check(
  socket.options.url.includes("language_code=ja") &&
    socket.options.headers.get("xi-api-key") === "test",
  "ElevenLabs connection",
);
socket.receive({ message_type: "session_started" });
const pcm = new Int16Array(3202);
pcm[1] = 1;
eleven.write(pcm.subarray(1, 3201));
eleven.commit();
check(
  socket.messages.length === 2 &&
    socket.messages[0].commit === false &&
    socket.messages[1].commit === true,
  "manual commit",
);
check(
  socket.messages[0].sample_rate === 16000 &&
    socket.messages[0].audio_base_64.startsWith("AQAA"),
  "PCM format",
);
socket.receive({ message_type: "partial_transcript", text: "あ" });
socket.receive({ message_type: "committed_transcript", text: "あい" });
check(
  results[4][1] && !results[5][1] && results[5][0] === "あい",
  "ElevenLabs results",
);
eleven.close();

class Local {
  static audioFormat = { sampleRate: 16000, channels: 1, bitsPerSample: 16 };
  constructor(options) {
    this.options = options;
  }
  start() {
    this.options.onReady();
  }
  write(bytes) {
    this.size = bytes.length;
  }
  commit() {
    this.options.onTranscript(String(this.size), false);
  }
  stop() {}
  close() {}
}
const local = new AudioTranscription({ ...options, provider: Local });
local.start();
local.write(new ArrayBuffer(320));
local.commit();
local.close();
check(
  results[6][0] === "320" && MockSocket.current === socket,
  "offline provider",
);
trace("PASS: realtime transcription\n");
