# 音声ファイルの文字起こし

[ElevenLabs](../elevenlabs/transcription/) または [OpenAI](../openai/transcription/) の
`manifest_transcription.json` をアプリの manifest に含めます。
どちらも `transcription` という名前で読み込むため、通常は片方を選びます。

```js
import transcription from "transcription";
import Resource from "Resource";
import config from "mc/config";

const text = await transcription({
  apiKey: config.api_key,
  audio: new Resource("speech.wav"),
  language: "ja",
});
```

- `audio` には Resource、ArrayBuffer またはそのビューを渡します。送信が完了するまで内容を変更しないでください。
- `language` を省略すると言語フィールドを送信しません。サンプルでは音声に合わせ、ElevenLabs は英語、OpenAI は日本語を指定しています。
- `model` の既定値は ElevenLabs が `scribe_v2`、OpenAI が `gpt-transcribe` です。
- [OpenAI](https://developers.openai.com/api/docs/guides/speech-to-text) の `gpt-transcribe` では `language: "ja"` を `languages[]=ja` として送信します。複数言語なら `language` の代わりに `languages: ["ja", "en"]` を指定できます。`prompt` で文脈、`keywords: ["Moddable", "XS"]` で用語を指定できます。
- [ElevenLabs](https://elevenlabs.io/docs/api-reference/speech-to-text/convert) は既定で音声イベントのタグ付けとタイムスタンプを無効にします。タグ付けは `tagAudioEvents: true` で有効になります。単語や文字の時刻を取得するには `raw: true` と `timestampsGranularity: "word"` または `"character"` を併用します。
- WAV 以外では `filename` と `mimeType` を一緒に指定します。例として MP3 なら `"speech.mp3"` と `"audio/mpeg"` を指定します。音声の変換は行いません。
- 既定では文字列を返します。`raw: true` でサービスが返した JSON 全体を取得できます。追加フィールドの有無はサービスやモデルによります。
- HTTP エラー時は `APIError` の `status`、`statusText`、`detail` を確認できます。通信エラー時は `cause`、成功応答が不正な JSON のときは `SyntaxError` を確認してください。

送信時は multipart のヘッダー、音声のビュー、末尾を順に書き込みます。
音声ファイル自体は事前に用意し、応答は全文をメモリに保持して JSON として解析します。

## オフラインテスト

`common/transcription-test` で次のコマンドを実行します。

```sh
mcconfig -dl -m -p sim/moddable_six
```

HTTPS クライアントをモックに差し替えるため、API キーは不要です。
エラー処理のテストで例外のトレースが出た後、最後に
`PASS: 81234 audio bytes sent as views` が表示されることを確認します。
xsdb は `quit` で終了します。
