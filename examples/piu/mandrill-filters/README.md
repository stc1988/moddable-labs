# Mandrill filters — Moddable Six

画面のどこをタップしても、次のフィルタへ進みます。原画像を含む13種類で一周します。

1. Original（原画像）
2. Grayscale（グレースケール）
3. Gaussian blur（3×3 ガウシアンぼかし）
4. Sharpen（シャープ化）
5. Edge detect（ラプラシアンの絶対値）
6. Emboss（エンボス、128のオフセット）
7. Sepia（セピア色、整数係数のRGB変換）
8. Negative（RGB各色の反転）
9. Threshold（輝度128をしきい値とする白黒二値化）
10. Posterize（RGB各色を0・85・170・255の4段階に削減）
11. Sobel（輝度のSobel輪郭。`(|Gx|+|Gy|+2)/4`を整数で計算し255にクランプ）
12. Median（RGB各色の3×3中央値）
13. Mosaic（12×12画素ごとの平均色、四捨五入）

下部に画像処理のみの経過時間をミリ秒で表示します。描画・タッチ遅延は含みません。
画像は192×192、RGB565BE。毎回原画像から計算し、端は最近傍ピクセルで延長します。
原画像はフラッシュ上のResourceのまま読み、出力の73,728バイトのSharedArrayBufferを再利用します。

ESP32ではESP Component Registryの`espressif/esp-dsp` **1.8.2**を利用し、
ぼかしは縦横に分離し、縦方向をCで、横方向を`dsps_conv_f32`で行単位に処理します。
ESP32-S3では、この畳み込みはXtensa向けの`dsps_conv_f32_ae32`に解決されます。
シャープ化・輪郭抽出もRGB各チャネルを1行ごとに畳み込み、縦方向の補正をCで加えます。
エンボスは行和・行差に対する2本の畳み込みを合成します。
1画像のESP-DSP呼び出しは、ぼかし・シャープ化・輪郭抽出が各576回、エンボスが1,152回です。
原画像はRGB565データを直接コピーし、グレースケールは1回のRGB読み出しと整数演算で変換します。
シミュレータでは同じカーネルをポータブルCで計算します。

Cソースはmanifestの`platforms`で選択します。
`esp32`では`esp32/filters-platform.c`（ESP-DSPとESPタイマー）、
その他では`portable/filters-platform.c`（Cの内積と単調時計）を使います。
既存フィルタ・内訳集計・XS連携は共通の`filters.c`、追加7種類は`extras.c`に置いています。
SobelもESP32ではESP-DSPの行畳み込みを使用し、ほかの追加フィルタは通常のC処理です。
Sobelは輝度3行のキャッシュを使い、1画像あたり384回のESP-DSP呼び出しで計算します。

既存の3×3フィルタでは、RGB565から変換した3行分のRGB値を循環バッファで再利用します。
左右の境界画素も行の変換時に補い、近傍ごとの再変換・境界判定を減らしています。
通常処理の一時領域はぼかしが11,664バイト、シャープ化・輪郭抽出・エンボスが16,344バイトで、
終了時（エラー時を含む）に解放します。途中では丸め・クランプをせず、最後にRGB565へ変換します。
原画像とグレースケールは追加の作業領域を確保しません。
追加7種類のうち、Sobelは5,448バイト、Medianは1,746バイトの3行キャッシュ等を確保し、終了時に解放します。
その他は追加の動的作業領域を確保しません。近傍処理の画像端は最近傍の画素を複製します。
シャープ化・輪郭抽出・エンボスは、ESP-DSPの整数値の浮動小数点出力を整数へ変換してから
補正・絶対値・クランプ・RGB565化を行います。ぼかしの小数を含む出力にはこの方法を使いません。

## 実行

このディレクトリから実行してください。実機ではESP-IDFの環境を先に読み込みます。

```sh
mcconfig -dl -m -p esp32/moddable_six
```

シミュレータ:

```sh
mcconfig -dl -m -p sim/moddable_six
```

自動切り替え・計測用（通常起動はタップ操作のみ）:

```sh
mcconfig -dl -m -p sim/moddable_six mandrillAutoTest=true
```

自動モードは5秒安定化、5秒待機、1秒間隔で39回切り替え（13種類×3周）、5秒回復観測して停止します。
合計約54秒です。計測中はタップによる切り替えを無効にします。
`info instruments`で対象アプリの資源使用量を確認できます。
実機の計測はターゲットを`esp32/moddable_six`に変更します。

実機での反復計測（タップ不要）:

```sh
mcconfig -dl -m -p esp32/moddable_six mandrillAutoTest=true
```

内訳も記録する場合:

```sh
mcconfig -dl -m -p esp32/moddable_six mandrillAutoTest=true mandrillProfile=true
```

通常負荷の資源使用量は最初のコマンドで、処理内訳は2番目のコマンドで別々に測ります。
xsdb接続後に`info threads`で対象VMを確認し、`thread 1`でアプリを選んで
`info instruments`を繰り返し取得します。GT911 WorkerのCPU・メモリ個別計測は別途必要です。
計測終了は`MANDRILL: 39 switches passed`と画面の`Auto complete`で確認できます。終了後に`quit`を送ります。
設定を無効にする場合は末尾の引数を省略してください。コマンド末尾の`false`は文字列として渡されます。

## 処理時間の内訳ログ

実機で次のように起動し、Gaussian blur・Sharpen・Edge detect・Embossに切り替えてください。

```sh
mcconfig -dl -m -p esp32/moddable_six mandrillProfile=true
```

通常の全体時間に続き、`MANDRILL PROFILE:`の1行に以下の値を出します（単位はすべてマイクロ秒）。

- `prepare`: 3行キャッシュの初期化・更新と、行畳み込み用の入力作成。
- `dsp`: ESP-DSPによる横方向の行畳み込み。呼び出し周辺の処理も含みます。
- `pack`: 縦方向の補正・合成、絶対値・オフセット・クランプ・丸め、RGB565変換と書き込み。
- `total`: 計測用処理全体。上記のほか時計の読み取り、集計、一時領域の確保・解放を含みます。

通常処理を測った後、同じフィルタの計測パスを1回追加実行します。
すべて192画素の行単位（ログ末尾`192-pixel rows`）で計測します。
C側で区間時間を集計し、完了後にJavaScript側から1行だけ出力します。
画素ごとの時計読み取り・ログ出力は行いません。計測パスの一時領域は、
ぼかしが11,664バイト、ほかが16,344バイトで、終了時に解放します。
通常パスと同じ行処理に時計読み取りを加えています。
計測負荷やキャッシュ条件の影響があるため、通常処理の時間を厳密に分解した値ではありません。
内訳の比率を見て次の調査対象を決めるための診断モードです。表示・タッチ待ち時間は含みません。
有効時はフィルタを2回計算するので、操作の待ち時間が増えます。
Original/Grayscaleと追加7種類は全体時間のみを出します。
`mandrillProfile`の既定値は`false`です。

## 画像の出典

[USC-SIPI Image Database: 4.2.03 Mandrill (a.k.a. Baboon)](https://sipi.usc.edu/database/database.php?volume=misc&image=10)
の512×512カラーTIFFを192×192に縮小し、RGB565BEに変換しました。
`assets/mandrill.rgb565`はヘッダーなしのピクセルデータです。

参照: [ESP-DSP公式API](https://docs.espressif.com/projects/esp-dsp/en/latest/esp32/esp-dsp-apis.html)、
インストール済みSDKのPiu/Texture・Bitmap・XS in C。
