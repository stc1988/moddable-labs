# AudioTranscription

マイクまたは外部 PCM をリアルタイムに文字起こしします。共通モジュールは
ChatAudioIO、Worker、AudioOut、ネットワークに依存しません。

## サンプル

- [OpenAI](../../../../examples/network/services/openai/transcription-realtime/) は
  [gpt-live-transcribe](https://developers.openai.com/api/docs/guides/realtime-transcription) を使います。入力は 24 kHz です。
- [ElevenLabs](../../../../examples/network/services/elevenlabs/transcription-realtime/) は
  [scribe_v2_realtime](https://elevenlabs.io/docs/api-reference/speech-to-text/v-1-speech-to-text-realtime) を使います。入力は 16 kHz です。

各サンプルのディレクトリで、環境変数にキーを設定してから実行します。
キーを指定すると接続準備が完了した時点で録音と外部サービスへの送信が始まります。
キーはビルド成果物に含まれるので配布には使わないでください。

```sh
mcconfig -dl -m -p sim/moddable_six api_key="$STT_API_KEY"
```

## 組み込み方

アプリの manifest にこのディレクトリと `providers/openai` または
`providers/elevenlabs` を含めます。マイクを使う場合のみ
`manifest_audio_input.json` も追加して `input: AudioInput` を指定します。

```js
import AudioTranscription from "AudioTranscription";
import OpenAI from "transcription/openai";
import config from "mc/config";

const stt = new AudioTranscription({
  provider: OpenAI,
  apiKey: config.api_key,
  language: "ja",
  onReady() {
    // ここから外部入力を開始し、録音のペースで stt.write(pcm) を呼びます。
  },
  onTranscript(text, partial, id) {
    trace(`${partial ? "途中" : "確定"} ${id ?? ""} ${text}\n`);
  },
  onError(error) {
    trace(`${error.message}\n`);
  },
});
stt.start();
```

- 入力は `stt.audioFormat` に合わせたモノラルの符号付き 16 bit リトルエンディアン PCM です。WAV ヘッダーやサンプルレート変換は扱いません。2 バイト境界に揃えた ArrayBuffer またはビューを渡します。
- `onReady` の後に `write(pcm)`、発話の終わりで `commit()` を呼びます。途中結果は毎回その発話の全文を返すので、表示を置き換えてください。OpenAI の結果は発話順に届くとは限らず、第3引数に発話 ID が入ります。
- `vad: true` では発話後の無音で自動確定します。既定値は `vad: { threshold: 300, silenceMs: 500 }` です。判定には PCM の平均絶対振幅を使います。無音中も送信します。
- `stop()` は録音と接続を終了し、未確定の音声を破棄します。最後の結果が必要なら先に `commit()` を呼び、確定通知を待ちます。`stop()` 後は `start()` で再開できます。`close()` 後は再開できません。
- 両社とも最大 100 ms の PCM をまとめ、最後のフレームを確定時に送ります。WebSocket の送信待ちが 8 KiB 以上になると PCM を最大 10 フレーム保持し、20 ms ごとに再送信可能か確認します。上限を超えると録音と接続を止め、エラーを通知します。ESP32 のクラウド用 manifest では TCP 送信バッファを 24 KiB に設定します。ファイル全体を一度に送る用途にはファイル版を使ってください。

## ローカル認識への拡張

独自のプロバイダーを使う場合は共通 manifest とその実装だけを含めます。
クラスに静的な `audioFormat`（`sampleRate`、`channels: 1`、`bitsPerSample: 16`）を定義し、
コンストラクターで受け取った `onReady`、`onTranscript`、`onError` を使用します。
`start()` で初期化後に準備完了を通知し、`write(bytes)` で Uint8Array を受け取り、
`commit()` で発話を確定します。非同期処理のために入力を保持するときはコピーしてください。
`stop()` と `close()` で処理を停止しリソースを解放します。再開時には新しいインスタンスを生成します。

## テスト

`realtime-test` で `mcconfig -dl -m -p sim/moddable_six` を実行します。
マイクと WebSocket は模擬実装です。送信待ち超過の例外を意図的に発生させた後、
`PASS: realtime transcription` が出れば成功です。ローカルプロバイダーは
インターフェース検証用で、実際の音声認識モデルを含みません。
