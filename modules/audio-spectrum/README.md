# Audio Spectrum

表示に依存しない、マイク入力・FFT・表示感度補正の共通モジュールです。
Piuや画面、タイマーは含みません。ESP-NOWのmanifestとは独立しています。

## マイクから使う

アプリのmanifestで、`examples/manifest_base.json`と、このディレクトリをincludeしてください。
例えばこのリポジトリの`examples/io/audioin/spectrum`からは次の指定です。

```json
"include": [
  "$(MODDABLE)/examples/manifest_base.json",
  "../../../../modules/audio-spectrum"
]
```

```js
import AudioSpectrum from "audio-spectrum";

const spectrum = new AudioSpectrum({ sensitivityDb: -10 });
spectrum.start();

// アプリ側のタイマーやPiuのonTimeChangedから呼ぶ
const values = spectrum.sample(33);
// values: 32帯域の0〜1の値。棒、曲線、円形など好きな形で描画する。
const dbfs = spectrum.levels;
// dbfs: 感度補正前の32帯域の強度（−80〜0dBFS）

// 使用を終えたらマイクを解放する
spectrum.close();
```

`start()`は入力を開始、`stop()`は入力を止めて解析状態をリセットします。
`stop()`後は再び`start()`できます。`close()`は繰り返しても安全で、
閉じた後の`start()`、`stop()`、`sample()`、`levels`は例外になります。
`Symbol.dispose`にも対応しています。

`sample(elapsed)`は、前回からの経過時間（ミリ秒、省略時33）を受け取ります。
完成した最新フレームがあるときだけFFTを実行し、毎回感度補正を更新します。
棒の平滑化、ピーク保持、描画はアプリ側で行ってください。
更新頻度が変わっても自動感度の追従速度が変わらないよう、経過時間を使用します。
実際の経過時間を渡すと、描画落ちにも追従できます。

音声形式は24kHz・16bit符号付きモノラルPCM、512点FFT、32帯域、約47Hz〜8kHzで固定です。
低域は最低1FFTビンを割り当てた、対数スケールに近い帯域分けです。
Macでは既定マイク、Moddable Sixではターゲット定義の内蔵マイクを使います。
マイク入力は1インスタンスで所有し、複数表示はその結果を共有してください。

## 録音済みPCMなどを使う

マイクが不要なら`manifest_analyzer.json`だけをincludeします。
こちらは音声入力ドライバもPiuも含みません。

```js
import SpectrumAnalyzer from "audio-spectrum/analyzer";

const analyzer = new SpectrumAnalyzer({ sensitivityDb: 0 });
analyzer.analyze(pcmBuffer); // 1024バイトのArrayBuffer（512サンプル）
const values = analyzer.sample(33);
const dbfs = analyzer.levels;
```

`analyze()`は補正前のdBFS配列を返します。`sample()`は表示用配列を返します。
`reset()`で自動感度と配列を初期化できます。`gainDb`で現在の自動感度補正量を取得できます。
Cの作業領域は静的なので、FFT関数は複数タスクから同時に呼ばないでください。

どちらのクラスも結果配列を再利用します。配列は読み取り用として扱い、
スペクトログラムなどで履歴を残す場合は`values.slice()`などでコピーしてください。
音声のフレームも再利用し、描画より入力が速いときは最新の完成フレームを優先します。
入力通知ごとに1回だけ読み取り、読み取り後にFFTフレームへ分割します。
ESP32のDC補正がFFT境界で余分にかからないようにしています。
読み取りバッファは2048バイトから始め、通知サイズが容量を超えたときだけ拡張します。

## 表示感度

高域ほど最大12dB補正し、音量に応じて最大24dBの自動感度補正を加えます。
生の値が−65dBFS以下の帯域は表示せず、最大帯域が−55dBFS以下なら自動感度を上げません。
`sensitivityDb`はその後に適用する全体補正です。負の値で低感度になります。
設定はインスタンスごとに保持し、モジュール自体は`mc/config`に依存しません。
サンプルは実機で−10dB、Macで0dBを渡しています。
これは音楽の見栄え用の補正で、音圧レベル（SPL）の測定ではありません。

## 検証と参照

リポジトリのルートから実行します。

```sh
python3 examples/io/audioin/spectrum/tests/fft.py
node examples/io/audioin/spectrum/tests/drawing.mjs
```

参照した指針: SDKの`guides/binary`、`guides/implement419`のclose・constructor cleanup、
`documentation/tools/manifest.md`、`documentation/xs/XS FFI.md`、現行AudioIn実装。
音声入力・FFT専用のGuideはないため、SDKの実装と`examples/io/audioin`を参照しています。
これはプロジェクト独自のAPIです。
