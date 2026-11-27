# マイク・スペクトラムアナライザ

Moddable Sixの内蔵PDMマイクを使用する、320×240横画面のサンプルです。
ESP-NOWやWi-Fiは使用しません。

## ビルド・書き込み

Moddable SDKと、そのチェックアウトが指定するESP-IDFをセットアップして実行します。

```sh
cd examples/io/audioin/spectrum
mcconfig -dl -m -p esp32/moddable_six
```

コンパイルだけ確認する場合は `-t build` を追加します。
manifestの `rotation: 90` で縦向きの240×320パネルを横向きにします。

## Macシミュレータ

同じコードをMacのマイク入力で動かせます。Moddable Sixの外観と320×240の横画面を使います。
ESP-IDFのセットアップは不要です。

```sh
cd examples/io/audioin/spectrum
mcconfig -dl -m -p sim/moddable_six
```

初回にmacOSがマイクへのアクセス許可を求めた場合は許可してください。
入力デバイスはmacOSの既定のマイクを使用します。
コンパイルのみ確認する場合は `-t build` を追加します。
実機の処理速度や内蔵マイクの感度は、このシミュレータでは検証できません。

## 処理の分担

- `modules/audio-spectrum`: マイク入力・FFT・感度補正を共通化したモジュールです。
- `modules/audio-spectrum/spectrum.c`: 平均値除去、Hann窓、512点radix-2 FFT、32帯域のピーク振幅計算を行います。
- 共通モジュールのmanifestでFFIを定義します。サンプルはモジュールをincludeするだけです。
- `main.js`はPiuの`Port`から33msを目標に`sample()`を呼び、実際の経過時間で感度補正・バーの平滑化・ピーク保持を更新します。描画コールバック内では解析しません。

FFTの周波数分解能は46.875Hzです。DCを除き、低音域を細かく、高音域を広くまとめた
対数スケールに近い32帯域（約47Hz〜8kHz）で表示します。低域はFFTの分解能に合わせて最低1ビンを割り当てます。
解析値は−80〜0dBFSです。表示には高域ほど最大12dB、全体には最大24dBの自動感度補正を加えます。
補正後の−65〜−5dBをバーの高さに対応させます。生のdBFS値は変更しません。
音圧レベル（dB SPL）ではありません。
Hann窓の振幅を補正した帯域内最大値なので、帯域全体の積算パワーでもありません。
バーには速い立ち上がりと緩やかな減衰を付けています。
音楽プレーヤー風の青〜紫のグラデーション、LED風の区切り、約400ms保持してから落下する
ピーク表示を使います。横軸はBASS / MID / TREBLEで示します。
補正前に−65dBFS以下の帯域は表示しません。最大帯域が−55dBFSを超えたときだけ
自動感度を上げ、静かなときには元に戻します。感度はゆっくり上げ、大きな音には速めに下げます。
これは音楽の動きを見やすくする表示補正で、測定用途のフラットなスペクトラムではありません。

取り込み中のバッファと完成フレームを分け、描画より入力が速い場合は最新の完成フレームを使用します。
入力は通知ごとにまとめて読み、その後でFFTフレームに分割します。ESP32の読み取りごとのDC補正が、FFT境界で余分にかかるのを防ぎます。
大きなPCM・FFTバッファは再利用します。読み取りバッファは2048バイトから始め、より大きい通知が来たときだけ拡張します。コピーには小さなTypedArrayビューを生成します。
Cの作業領域は静的なので、この解析関数は複数タスクから同時に呼ばないでください。

実機の描画速度、マイク感度、取りこぼしの有無はデバイス上で確認してください。

## ホスト上のFFT確認

```sh
python3 examples/io/audioin/spectrum/tests/fft.py
```

リポジトリのルートから実行します。Cコンパイラが必要です。
無音、直流成分の除去、5種類の既知周波数と−6dBFSの振幅を確認します。

参照: SDKの `guides/binary`、`examples/io/audioin/levelmonitor`、
`documentation/xs/XS FFI.md`、PiuのPort仕様、Moddable Sixのターゲット定義。
音声入力とFFTに対応する専用Guideはないため、SDKの現行実装とサンプルを参照しています。

描画命令数の回帰確認（Node.js）:

```sh
node examples/io/audioin/spectrum/tests/drawing.mjs
```

全バーとピークが最大の状態でも描画命令数が増えすぎないことを確認します。
Piuの`commandListLength`とPocoの`displayListLength`は別のバッファです。
LEDの区切りは全バー共通の水平線として描き、命令数を抑えています。

実機（ESP32）の表示感度はMac版より10dB下げています。manifestの
`platforms.esp32.config.spectrumSensitivityDb`で調整できます。
`-6`なら少し高感度に、`-14`ならさらに低感度になります。
この補正は自動感度調整の後に適用するため、自動調整で相殺されません。

別の表示アプリでの再利用方法は [共通モジュールの説明](../../../../modules/audio-spectrum/README.md) を参照してください。
