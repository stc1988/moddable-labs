# 検証・計測記録

2026-11-27、Moddable SDK `7e2eb11ff144396f1538296b72f045f9be2635a1`。

## 動作とビルド

- `node $MODDABLE/tools/test-examples/index.js sim/moddable_six --example examples/piu/mandrill-filters`: 起動検証PASS。
- アプリのディレクトリから`mcconfig -d -m -p esp32/moddable_six -t build`: ESP-IDF 6.1、ESP-DSP 1.8.2で成功。書き込みは未実施。
- `mcconfig -dl -m -p sim/moddable_six mandrillAutoTest=true`: 自動で18回切り替え（全6種類を3周）、例外なし。
- C処理の独立チェック: 原画像の完全一致、全6種類の中央・四隅・端付近を別計算と比較、入力の不変性、不正モードの拒否を確認。
- 通常起動時の自動切り替えは無効。画面確認ツールが応答せず、タップ入力と画面レイアウトの目視検証は未完了。

## シミュレータの資源使用量

対象VMはThread 1 `mandrill-filters`。アプリはWorkerを使いません。
起動接続後5秒安定化、5秒baseline、18秒切り替え、5秒回復を観測。
`info instruments`を約1.1秒間隔で送信し、安定化4、baseline 4、切り替え16、回復6の計30表示を保存しました。
最後の回復表示は終了直前の追加取得のため、直前と同じサンプルの可能性があり、独立サンプル数とはしていません。

| 指標 | baseline範囲 | 切り替え中範囲 | 回復中範囲（最終値） |
| --- | ---: | ---: | ---: |
| Chunk used (bytes) | 18,632–22,904 | 15,104–32,312 | 12,536–32,768 (13,304) |
| Slot used (bytes) | 41,056–64,288 | 16,000–64,384 | 13,568–39,520 (18,176) |
| Stack used (bytes) | 1,792 | 1,792–2,400 | 1,792–2,400 (1,792) |
| Timers | 1 | 1 | 1 |
| Files | 0 | 0 | 0 |
| Network sockets | 0 | 0 | 0 |

Chunk容量は32,768 bytes、Slot容量は65,504 bytes、Stack容量は12,288 bytes。
availableは容量であり空き容量ではありません。
73,728 bytesの画素用SharedArrayBufferは別途確保されます。この表はアプリ全体のRAM使用量を表しません。
CPU負荷とシステム空きメモリは、このtargetでは未取得です。
GCは切り替え・回復中とも表示値0–1。区間値の合計や全期間のGC総数は算出していません。
最終のヒープ使用量はbaselineより低下しましたが、33秒の観測のみで長時間のリーク不存在を保証できません。

処理時間（シミュレータ、描画を除外）: Original 1 ms、Grayscale 1 ms、Gaussian blur 7–8 ms、
Sharpen 8 ms、Edge detect 8 ms、Emboss 9–10 ms。
これはデスクトップ上のポータブルC実装の値です。ESP32の性能・releaseビルドの性能を表しません。
デバッガと自動切り替えタイマーの影響が含まれ、1秒未満のピークは取り逃がし得ます。

元ログ:

- `/private/tmp/mandrill-instruments.log`（xsdb）
- `/private/tmp/mandrill-instruments.json`（JSONデコーダで抽出）
- `/private/tmp/mandrill-sample-times.jsonl`（単調時計によるコマンド送信時刻）
- `/private/tmp/mandrill-esp32-build.log`（実機ビルド）

## 参照した指針

Guidance consulted: SDK AGENTS.md、Binary Data GuideとImmutable ArrayBuffers、XS in Cのバッファ寿命、
Piu MC/Texture・Port、commodetto/Bitmap、ESP-DSP 1.8.2のdspi_dotprod実装。
No applicable Guide found: Piu GUIとESP-DSP画像処理（上記の実装・型定義・公式APIを参照）。

## 処理内訳ログの追加

`mandrillProfile=true`で、3×3フィルタを32画素ずつ段階実行する診断パスを追加しました。
通常処理の後に追加実行し、prepare / dsp / pack / totalをマイクロ秒で1行に記録します。
通常ループとは処理順序が変わるため、既存の367 ms等の厳密な内訳ではありません。

- 通常モード: `node $MODDABLE/tools/test-examples/index.js sim/moddable_six --example examples/piu/mandrill-filters`で起動PASS。
- 計測モード: アプリのディレクトリで`mcconfig -dl -m -p sim/moddable_six mandrillAutoTest=true mandrillProfile=true`を実行し、4種類すべての内訳ログを確認。
- ホストC比較: 4種類すべて、通常処理と診断パスの画像を全バイト比較して一致。元画像の不変性と区間合計≦全体時間を確認。
- 元ログ: `/private/tmp/mandrill-profile-runtime.log`。

Guidance consulted: Time Guide / Get Microseconds、XS in C、SDKのesp_timer連携、既存ESP-DSP実装。
PiuとESP-DSP画像処理そのものに該当するGuideはありません。
実機での内訳値は未計測です。

実機向けの追加計測コードは、アプリのディレクトリで
`mcconfig -d -m -p esp32/moddable_six -t build mandrillProfile=true`を実行してビルド成功。
ビルドログは`/private/tmp/mandrill-profile-build.log`。

## platformsによるCソース分離

プラットフォーム条件のプリプロセッサ分岐を削除し、共通処理から内積と時計の関数を呼ぶ構成に変更しました。
manifestの`platforms.esp32`で`esp32/filters-platform.c`、フォールバックの`platforms["..."]`で
`portable/filters-platform.c`を選択します。
生成された両targetの`manifest_flat.json`で、対応するバックエンドだけが含まれることを確認しました。

検証:

- `node $MODDABLE/tools/test-examples/index.js sim/moddable_six --example examples/piu/mandrill-filters`: 起動PASS。
- アプリのディレクトリで`mcconfig -d -m -p esp32/moddable_six -t build mandrillProfile=true`: 成功。
- ホストC比較: 分離前後の全6フィルタ、および4種類の計測パスの出力が全バイト一致。
- ビルドログ: `/private/tmp/mandrill-platform-build.log`。

分離後の実機動作・性能値は未測定です。上の性能表は分離前の記録です。
Guidance consulted: SDK AGENTS.md、manifest.mdのmodules / platformsと既存audio-spectrumのplatforms構成。
No applicable Guide found: manifestによるネイティブCソース選択（SDKのmanifestリファレンスを参照）。

## 3行キャッシュによる準備処理の改善

3×3フィルタでは、元画像をRGB565からRGBの浮動小数点値へ行単位で変換し、3行の循環バッファで再利用します。
左右の境界画素は行変換時に補い、上下の端は行のコピーで再現します。
各入力画素のRGB565読み出しは1回となり、近傍ごとの読み出し・変換・境界判定を削減しました。
ESP-DSPの関数、カーネル、丸め、出力形式、platformsによるソース選択は維持しています。

通常パスの一時領域は6,984 bytes、診断パスは合計10,824 bytes。
各呼び出しの終了時とDSPエラー時に解放し、確保できなければエラーを返します。
診断のprepareには行キャッシュの初期化・更新も含めます。

検証:

- マンドリル、黒、白、固定seedのランダム、行・列で変化する画像の5種類について、全6フィルタが改善前と全バイト一致。
- 4種類×5画像の診断パスも同じ出力。入力の不変性と時間の区間合計≦全体時間を確認。
- AddressSanitizer / UndefinedBehaviorSanitizerで範囲外アクセスなし。
  通常終了・メモリ確保失敗・DSPエラーを注入し、一時領域が残らないことを確認。
- `node $MODDABLE/tools/test-examples/index.js sim/moddable_six --example examples/piu/mandrill-filters`: 起動PASS。
- アプリのディレクトリから`mcconfig -d -m -p esp32/moddable_six -t build mandrillProfile=true`: ビルド成功。
- 同じディレクトリから`mcconfig -dl -m -p sim/moddable_six mandrillAutoTest=true mandrillProfile=true`: 全6種類の処理と4種類の内訳ログを確認。

元ログは`/private/tmp/mandrill-row-build.log`、`/private/tmp/mandrill-row-runtime.log`。
ホストCのぼかし10回比較は`/private/tmp/mandrill-row-host-comparison.json`。
ホスト比較は改善前平均1.093 ms（1.046–1.231 ms）、改善後平均1.128 ms（0.694–2.076 ms）でばらつきが大きく、速度向上の証拠とは扱いません。
実機での改善後の時間・メモリ使用量は未測定です。
利用者提供の改善前ログでは通常処理373–374 ms、診断prepare約249 msでした。
同じ実機・debug設定・操作で再計測して比較する必要があります。

Guidance consulted: Binary Data Guide、XS in Cのバッファ寿命、既存のESP-DSP 1.8.2実装。
No applicable Guide found: 3行キャッシュによる画像フィルタ最適化（既存C実装と改善前出力を基準に検証）。

## 実機の自動切り替え計測（2026-11-27）

対象は`examples/piu/mandrill-filters`、実機`esp32/moddable_six`（ESP32-S3）。
SDK `7e2eb11ff144396f1538296b72f045f9be2635a1`、ESP-IDF 6.1、ESP-DSP 1.8.2、debug + xsdb。
`$MODDABLE/AGENTS.md`とTime Guide、espSampleInstrumentation / modInstrumentMachineResetを確認しました。
ESP-IDFを有効にした同一シェルでmcconfigとNode.jsを確認し、`/dev/cu.usbserial-0001`に書き込んで計測しました。

自動切り替えは既存の`mandrillAutoTest=true`を利用しました。
起動後5秒安定化、5秒待機、1秒間隔で18回切り替え（全6種類を3周）、5秒回復観測。
手動タップは行わず、ログ上の順番と18回の完了を確認しました。
対象はThread 1 `main`。Thread 2 `gt911/#worker`の個別ヒープは未測定です。
CPU・システム空きメモリはシステム側の値で、main VM専用の値ではありません。

アプリのディレクトリから実行したコマンド:

```sh
mcconfig -dl -m -p esp32/moddable_six mandrillAutoTest=true
mcconfig -dl -m -p esp32/moddable_six mandrillAutoTest=true mandrillProfile=true
```

xsdbで`help`、`set output json`、`info threads`を確認し、各取得前に`thread 1`を選択して
`info instruments`を約1.1秒間隔で送信しました。実機VMの接続ログを確認してから入力しました。
取得後は`quit`で終了しました。

### 通常処理の時間

| フィルタ | 今回の実測 | 回数 | 利用者提供の改善前値（参考） |
| --- | ---: | ---: | ---: |
| Original | 35–36 ms | 起動時1回＋3回 | 40–41 ms |
| Grayscale | 39 ms | 3回 | 44 ms |
| Gaussian blur | 163 ms | 3回 | 373 ms |
| Sharpen | 163 ms | 3回 | 373 ms |
| Edge detect | 164 ms | 3回 | 373 ms |
| Emboss | 165 ms | 3回 | 374 ms |

3×3フィルタは参考値との比較で約56%短縮しました。
改善前は利用者提供ログであり、今回こちらで同一条件の改善前ビルドを再計測したものではありません。
描画時間とタッチ応答時間はこの表に含みません。

### 通常処理の資源使用量

通常モードの観測完了は接続後約33.4秒。30応答、historyCountが異なる30サンプルを取得しました。
送信間隔の中央値は1.124秒（1.1秒を目標とし、最後の追加取得を含む範囲0.799–1.149秒）。
この33秒間ではhistoryCountの保持上限300に達していません。
最新値が直前のフェーズを含む可能性を避け、各フェーズの最初の1秒を表から除外しました。
表の取得数はbaseline 4、切り替え中15、回復後4です。残りは安定化区間または境界区間です。
送信・受信の単調時計時刻と対象スレッドを元ログと一緒に記録しました。

| 指標 | baseline | 切り替え中の観測範囲 | 回復後 |
| --- | ---: | ---: | ---: |
| Chunk used (bytes) | 9,980 | 10,568–15,140 | 15,140 |
| Slot used (bytes) | 12,784 | 12,944–14,224 | 14,224 |
| Stack used (bytes) | 976 | 1,424 | 976 |
| System bytes free (bytes) | 8,472,823 | 8,472,823 | 8,472,823 |
| CPU 0 (%) | 0 | 0 | 0 |
| CPU 1 (%) | 1 | 5–18 | 1 |
| Timers | 2 | 2 | 2 |
| Files | 0 | 0 | 0 |
| Network sockets | 0 | 0 | 0 |

Chunk容量78,848 bytes、Slot容量78,832 bytes、Stack容量8,192 bytes。
取得したGC区間値は0でした。JSヒープは回復後もChunkが5,160 bytes、Slotが1,440 bytes高いままです。
表示文字列・ログ生成などの未回収オブジェクトが候補ですが、この短い観測では原因を確定できません。
この増加だけでリークとは断定しません。
CPU 1とStackは待機時の水準に戻り、システム空きメモリ・Timers・Files・Socketsに残存増加は観測されませんでした。

System bytes freeはMALLOC_CAP_8BITの合計で、PSRAMを含みます。内部RAMの余裕とは同一視しません。
約1秒のサンプリングでは6,984 bytesの一時領域を確保して解放する瞬間を取り逃がし得るため、
一定の表示値は処理中にメモリを使っていないことを意味しません。
CPUは各コア別の区間値で、合算していません。描画・GCは区間ごとにリセットされるため、取得間の総数は算出していません。

### 内訳計測を有効にした別の実機試行

同じ33秒・18回切り替えで、通常処理の後に診断パスを追加実行しました。
各3×3フィルタの診断パスは3回ずつ測定し、30応答・30個の異なるhistoryCountを取得しました。
境界1秒を除いた資源サンプル数はbaseline 4、切り替え中15、回復後4です。

| フィルタ | prepare (ms) | dsp (ms) | pack (ms) | total (ms) |
| --- | ---: | ---: | ---: | ---: |
| Gaussian blur | 21.674–21.699 | 124.115–124.124 | 23.808–23.864 | 172.659–172.665 |
| Sharpen | 21.683–21.722 | 124.105–124.111 | 23.191–23.213 | 172.019–172.023 |
| Edge detect | 21.676–21.727 | 124.103–124.116 | 20.373–20.427 | 169.208–169.215 |
| Emboss | 21.688–21.718 | 124.087–124.120 | 23.652–23.708 | 172.515–172.516 |

利用者提供の改善前prepare約249 msに対して、今回は約21.7 ms（参考比較で約91%短縮）。
ESP-DSP演算は約124 msで、準備処理を削減した後は演算部分の比率が大きくなっています。
これは32画素単位の診断パスの値であり、通常処理163–165 msの厳密な分解ではありません。

| 指標 | baseline | 切り替え中の観測範囲 | 回復後 |
| --- | ---: | ---: | ---: |
| Chunk used (bytes) | 10,020 | 11,428–24,564 | 24,564 |
| Slot used (bytes) | 12,912 | 13,248–16,464 | 16,464 |
| Stack used (bytes) | 976 | 1,424–1,488 | 976 |
| System bytes free (bytes) | 8,472,823 | 8,472,823 | 8,472,823 |
| CPU 0 (%) | 0 | 0 | 0 |
| CPU 1 (%) | 1 | 5–35 | 1 |
| Timers / Files / Network sockets | 2 / 0 / 0 | 2 / 0 / 0 | 2 / 0 / 0 |

GCは取得区間では0。通常モードと同様、JSヒープは回復後も高いままで、長時間の増加やGC後の回収は未確認です。
内訳計測を有効にすると1回の切り替えでフィルタを2回実行し、ログも増えるため、
このCPU値を通常操作時の負荷とは扱いません。取得したサンプルだけの範囲で、区間間の取り逃がしがあります。
いずれもdebug＋接続中の測定で、release性能を保証しません。

元ログと解析結果:

- `/private/tmp/mandrill-device-normal.log`
- `/private/tmp/mandrill-device-normal-events.jsonl`（送信・受信の単調時計時刻）
- `/private/tmp/mandrill-device-normal-meta.json`（実行条件・完了結果）
- `/private/tmp/mandrill-device-normal-parsed.json`（JSONデコーダで抽出した応答とフェーズ別集計）
- `/private/tmp/mandrill-device-profile-clean.log`
- `/private/tmp/mandrill-device-profile-clean-events.jsonl`
- `/private/tmp/mandrill-device-profile-clean-meta.json`
- `/private/tmp/mandrill-device-profile-clean-parsed.json`

両試行とも18回の完了を確認し、例外・切断はありませんでした。終了後に今回開始したデバッガ・通信プロセスが残っていないことを確認しました。
接続検出・引数の扱いが不適切だった中間の試行は計測結果から除外しています。
Guidance consulted: moddable-performance、SDK AGENTS.md、Time Guide、ESP32と共通のinstrumentation実装。

## ぼかしの行単位処理（ESP-DSP呼び出し削減）

Gaussian blurだけを対象に、3×3のガウシアンカーネルを縦横の`[1, 2, 1] / 4`に分離しました。
縦方向は3行キャッシュからCで計算し、横方向はESP-DSP `dsps_conv_f32`に194画素のパディング済み行を渡します。
196要素の完全畳み込み出力から中央の192画素を選び、最後にだけ丸めてRGB565に戻します。
途中の値は1/4・1/16刻みでfloatに正確に表せるため、従来の3×3計算の結果を維持できます。

ESP-DSPの呼び出しは192×192×3=110,592回から192×3=576回になります。
ESP32-S3では`CONFIG_DSP_OPTIMIZED=y`とXtensaのFP/LOOPS条件により、
`dsps_conv_f32_ae32`が選ばれていることをビルドしたオブジェクトの未解決シンボルでも確認しました。
SIMD整数化ではありません。ESP32/portableのソース選択は引き続きmanifestのplatformsで行います。

処理の縦横分離、呼び出し回数の削減、Xtensa向け実装の利用を同時に行っているため、
速度差を呼び出し回数だけの効果と解釈することはできません。

検証:

- マンドリル・黒・白・固定seedランダム・行列で値を変えた画像の5種類×全6フィルタで、変更前と全バイト一致。
- 診断パスの出力も20ケースで一致。入力不変、時間の区間合計≦全体時間を確認。
- AddressSanitizer / UndefinedBehaviorSanitizerで範囲外アクセスなし。
  通常終了、メモリ確保失敗、DSPエラーを注入し、一時領域の解放を確認。
- `node $MODDABLE/tools/test-examples/index.js sim/moddable_six --example examples/piu/mandrill-filters`: 起動PASS。

### 実機の通常処理

前節と同じ実機、SDKコミット、ESP-IDF、debug設定を使用しました。
アプリのディレクトリで`mcconfig -dl -m -p esp32/moddable_six mandrillAutoTest=true`を実行。
5秒安定化・5秒baseline・1秒ごとに18回切り替え・5秒回復を測定しました。
対象VMはThread 1 main、gt911 Workerの個別ヒープは未測定です。

| フィルタ | 行単位化前（同実機の前試行） | 行単位化後（各3回） |
| --- | ---: | ---: |
| Original | 35–36 ms | 35–36 ms |
| Grayscale | 39 ms | 39 ms |
| Gaussian blur | 163 ms | 36 ms |
| Sharpen | 163 ms | 163 ms |
| Edge detect | 164 ms | 164 ms |
| Emboss | 165 ms | 165 ms |

ぼかしは約77.9%短縮、約4.5倍の速度になりました。描画・タッチ遅延は含みません。
ぼかしの作業領域は6,984から11,664 bytesへ4,680 bytes増加し、終了時に解放されます。

30応答・30個の異なるhistoryCountを取得。各フェーズの最初の1秒を除外した集計数はbaseline 4、負荷15、回復4。
コマンド送信・応答受信は単調時計で記録し、完了マーカーは接続から約33.4秒でした。

| 指標 | baseline | 切り替え中の観測範囲 | 回復後 |
| --- | ---: | ---: | ---: |
| Chunk used (bytes) | 9,980 | 10,564–15,128 | 15,128 |
| Slot used (bytes) | 12,784 | 12,944–14,224 | 14,224 |
| Stack used (bytes) | 976 | 1,440 | 976 |
| System bytes free (bytes) | 8,472,823 | 8,472,823 | 8,472,823 |
| CPU 0 (%) | 0 | 0 | 0 |
| CPU 1 (%) | 1 | 5–18 | 1 |
| Timers / Files / Network sockets | 2 / 0 / 0 | 2 / 0 / 0 | 2 / 0 / 0 |

負荷中に取得した15サンプルのCPU 1平均は前試行14.4%、今回11.87%。
サンプリングで取り逃がした区間を含む全期間の平均ではありません。
GC区間値はすべて0、JSヒープの未回収分とシステム空きメモリの解釈は前節と同じ制限があります。
一時作業領域の確保・解放中のピークは約1秒周期の観測では捉えられないことがあります。

### 行単位ぼかしの診断パス

同じ実機で`mcconfig -dl -m -p esp32/moddable_six mandrillAutoTest=true mandrillProfile=true`を実行。
18回の切り替え完了、例外なし。30応答・30個の異なるhistoryCountを取得しました。
ぼかしのログは`192-pixel rows`で、ほかのフィルタの`32-pixel blocks`とは区別します。

| ぼかしの診断値（各3回） | 従来3×3・32画素ブロック | 今回の縦横分離・行処理 |
| --- | ---: | ---: |
| prepare | 21.674–21.699 ms | 17.600–17.614 ms |
| dsp | 124.115–124.124 ms | 11.607–11.619 ms |
| pack | 23.808–23.864 ms | 7.003–7.015 ms |
| total | 172.659–172.665 ms | 36.693–36.697 ms |

今回はprepareに縦方向のフィルタ演算が入り、dspは横方向の行畳み込みだけです。
演算の段階と時計を読む頻度が変わるため、各項目を同じ処理の純粋な改善率とはみなしません。
主な速度比較は通常処理の163 ms→36 msを使います。

| 診断有効時の指標 | baseline | 切り替え中の観測範囲 | 回復後 |
| --- | ---: | ---: | ---: |
| Chunk used (bytes) | 10,020 | 11,624–27,072 | 27,072 |
| Slot used (bytes) | 12,912 | 13,248–16,464 | 16,464 |
| Stack used (bytes) | 976 | 1,440–1,504 | 976 |
| System bytes free (bytes) | 8,472,823 | 8,472,823 | 8,472,823 |
| CPU 0 (%) | 0 | 0 | 0 |
| CPU 1 (%) | 1 | 5–35 | 1 |
| Timers / Files / Network sockets | 2 / 0 / 0 | 2 / 0 / 0 | 2 / 0 / 0 |

表のサンプル数はbaseline 4、負荷15、回復4（フェーズ境界の1秒を除外）。
GCの取得区間値は0で、回復後のJSヒープ残存については今回も未回収オブジェクトかどうかの確定には至っていません。
通常モードと診断モードの追加負荷を混同せず、全体のRAMや一時領域の瞬間ピークをJSヒープ表から推定しません。
システム空きメモリはPSRAM込み、CPU値はコア別のシステム値です。

元ログ・条件・送受信時刻・解析結果:

- `/private/tmp/mandrill-batch-device-normal.log`
- `/private/tmp/mandrill-batch-device-normal-meta.json`
- `/private/tmp/mandrill-batch-device-normal-events.jsonl`
- `/private/tmp/mandrill-batch-device-normal-parsed.json`
- `/private/tmp/mandrill-batch-device-profile-clean.log`
- `/private/tmp/mandrill-batch-device-profile-clean-meta.json`
- `/private/tmp/mandrill-batch-device-profile-clean-events.jsonl`
- `/private/tmp/mandrill-batch-device-profile-clean-parsed.json`

両試行とも`quit`で終了し、今回開始したデバッガと通信プロセスの終了を確認しました。
これはdebugビルド＋デバッガ接続中の結果です。release性能や長時間のリーク不存在を保証しません。
Guidance consulted: SDK AGENTS.md、Time Guide、manifestのmodules/platforms、
ESP-DSP 1.8.2のdsps_conv API・ANSI C / Xtensa実装・プラットフォーム選択ヘッダー。
No applicable Guide found: Gaussianフィルタの行単位最適化（上記実装と従来出力で検証）。

## 残りのフィルタの行単位化と整数処理

シャープ化・輪郭抽出・エンボスも、画素ごとのESP-DSP内積呼び出しを廃止しました。
3行キャッシュ、端の複製、最後の丸め・クランプ、RGB565BE形式は維持します。
横方向の処理はESP-DSPの`dsps_conv_f32`（ESP32-S3ではXtensa向けae32実装）で行います。
以下でHは横方向の3点処理、T/M/Bは上・中・下の行です。

- Sharpen: `H[-1,5,-1](M) - T - B`。
- Edge detect: `abs(9*M - H[1,1,1](T+M+B))`。
- Emboss: `H[right-left](T+M+B) + H[1,1,1](B-T) + M + 128`。

負の係数を含め、途中ではクランプしません。入力と係数の範囲内では整数の中間結果がfloatに正確に収まります。
エンボスの方向を維持するため、畳み込みで係数順が反転することを考慮しています。
DSP呼び出しはシャープ化・輪郭抽出が各576回、エンボスが1,152回/画像です。

グレースケールはRGB565を1回だけ読み、RGB展開・輝度計算・RGB565化を整数で実行します。
原画像はRGB565の直接コピーにしました。両者は追加の作業領域を確保しません。
ぼかしの通常処理アルゴリズムは前節の方式のままです。

作業領域はぼかし11,664 bytes、残りの3×3フィルタ16,344 bytes。
後者は従来の通常パス6,984 bytesから9,360 bytes増え、呼び出し終了・DSPエラー時に解放します。
通常パスと診断パスは同じ行処理を通り、診断時だけ行ごとに時計を読みます。
ログ末尾はすべて`192-pixel rows`です。

検証:

- 7画像×全6フィルタで変更前のC実装と全バイト一致。マンドリル・黒・白・固定seedランダム・行列パターンに加え、RGB565の全65,536色を含む2画像で確認。
- 診断パスも28ケースで同一出力。入力不変と区間合計≦全体時間を確認。
- AddressSanitizer / UndefinedBehaviorSanitizerで範囲外アクセスなし。正常終了・メモリ確保失敗・DSPエラー時の作業領域解放を確認。
- `node $MODDABLE/tools/test-examples/index.js sim/moddable_six --example examples/piu/mandrill-filters`: 起動PASS。

### 通常モードの実機測定

SDKコミット`7e2eb11ff144396f1538296b72f045f9be2635a1`、ESP-IDF 6.1、ESP-DSP 1.8.2、
同じModdable Six実機とdebugビルドを使用しました。
アプリのディレクトリから`mcconfig -dl -m -p esp32/moddable_six mandrillAutoTest=true`を実行。
5秒安定化・5秒baseline・1秒ごとの18回切り替え・5秒回復、main VM Thread 1を計測しました。
GT911 Worker Thread 2の個別ヒープは未計測。CPU・システム空きメモリはシステム側の指標です。

| フィルタ | 今回の変更前（同実機の前試行） | 変更後（3回、Originalは起動時も含む） |
| --- | ---: | ---: |
| Original | 35–36 ms | 5 ms |
| Grayscale | 39 ms | 9 ms |
| Gaussian blur | 36 ms | 36 ms |
| Sharpen | 163 ms | 49 ms |
| Edge detect | 164 ms | 56–57 ms |
| Emboss | 165 ms | 71 ms |

描画とタッチ待ち時間を除くdebug時の処理時間です。
変更前はこの実機の前試行との比較であり、今回再度変更前を書き込んだ交互測定ではありません。

30応答・30個の異なるhistoryCountを取得しました。
フェーズ境界の最初の1秒を除いた集計数はbaseline 4、切り替え中15、回復後4です。
接続後約33.38秒で18回の完了マーカーを確認しました。
`info threads`で対象VMを確認し、`thread 1`選択後に`info instruments`を約1.1秒間隔で取得。
送受信の単調時計時刻を保存し、終了時は`quit`を送りました。

| 指標 | baseline | 切り替え中の観測範囲 | 回復後 |
| --- | ---: | ---: | ---: |
| Chunk used (bytes) | 9,980 | 10,564–15,068 | 15,068 |
| Slot used (bytes) | 12,784 | 12,944–14,224 | 14,224 |
| Stack used (bytes) | 976 | 1,440 | 976 |
| System bytes free (bytes) | 8,472,823 | 8,472,823 | 8,472,823 |
| CPU 0 (%) | 0 | 0 | 0 |
| CPU 1 (%) | 1 | 2–8 | 1 |
| Timers / Files / Network sockets | 2 / 0 / 0 | 2 / 0 / 0 | 2 / 0 / 0 |

取得15サンプルのCPU 1平均は5.33%（前試行11.87%）。取り逃がした区間を含む全体平均ではありません。
Chunk容量78,848 bytes、Slot容量78,832 bytes、Stack容量8,192 bytes。
GCの取得区間値は0。回復後のJSヒープ増加は未回収オブジェクトが候補ですが原因は確定していません。
システム空きメモリはPSRAMを含み、一時領域16,344 bytesの瞬間ピークは約1秒周期では捉えられないことがあります。

### 診断モードの実機測定

同じディレクトリで`mcconfig -dl -m -p esp32/moddable_six mandrillAutoTest=true mandrillProfile=true`を実行。
同じ33秒・18回切り替えで、各フィルタの内訳を3回ずつ取得しました。
30応答・30個の異なるhistoryCount、フェーズ境界除外後の集計数はbaseline 4、負荷15、回復4です。

| フィルタ | prepare (ms) | dsp (ms) | pack (ms) | total (ms) |
| --- | ---: | ---: | ---: | ---: |
| Gaussian blur | 18.117–18.170 | 11.950–11.990 | 7.169–7.233 | 37.758–37.765 |
| Sharpen | 6.840–6.933 | 11.934–12.008 | 31.207–31.371 | 50.603–50.638 |
| Edge detect | 18.604–18.628 | 11.925–11.976 | 27.439–27.466 | 58.510–58.514 |
| Emboss | 19.995–20.034 | 23.689–23.722 | 29.220–29.263 | 73.438–73.439 |

prepareは行入力の構築、dspは横方向の行畳み込み、packは縦方向の補正・合成と出力変換です。
通常モードと同じ行処理に時計読み取りを加えていますが、診断モードは通常処理の後にもう1回処理するため、
追加負荷・キャッシュ条件・debugの影響があります。通常処理と同一の時間になるとは限りません。
速度比較には前節の通常モードの値を使用します。

| 診断有効時の指標 | baseline | 切り替え中の観測範囲 | 回復後 |
| --- | ---: | ---: | ---: |
| Chunk used (bytes) | 10,020 | 11,624–26,880 | 26,880 |
| Slot used (bytes) | 12,912 | 13,248–16,464 | 16,464 |
| Stack used (bytes) | 976 | 1,440–1,504 | 976 |
| System bytes free (bytes) | 8,472,823 | 8,472,823 | 8,472,823 |
| Timers / Files / Network sockets | 2 / 0 / 0 | 2 / 0 / 0 | 2 / 0 / 0 |

この診断試行のCPU 0 / CPU 1は全応答で0%と表示されました。
通常モードの非ゼロ値や処理時間と整合しないため、この試行のCPU値を負荷比較には採用しません。
SDKではCPU getterが共有カウンタを読み出してリセットしますが、今回0表示になった原因は未特定です。
GC区間値は取得分では0で、回復後のJSヒープ残存の原因・長時間の増加・GC後の回収は未確認です。

元ログ・実行条件・送受信時刻・解析結果:

- `/private/tmp/mandrill-all-rows-device-normal.log`
- `/private/tmp/mandrill-all-rows-device-normal-meta.json`
- `/private/tmp/mandrill-all-rows-device-normal-events.jsonl`
- `/private/tmp/mandrill-all-rows-device-normal-parsed.json`
- `/private/tmp/mandrill-all-rows-device-profile-clean.log`
- `/private/tmp/mandrill-all-rows-device-profile-clean-meta.json`
- `/private/tmp/mandrill-all-rows-device-profile-clean-events.jsonl`
- `/private/tmp/mandrill-all-rows-device-profile-clean-parsed.json`

両試行で例外・切断なし、18回の完了と`quit`による終了を確認しました。
今回開始したデバッガ・通信プロセスが残っていないことも確認しました。
これはdebug接続中の結果で、release性能や長時間のリーク不存在を保証しません。
Guidance consulted: SDK AGENTS.md、Time Guide、ESP-DSP 1.8.2のdsps_conv APIとXtensa実装、XS in Cのバッファ寿命。
No applicable Guide found: 残りの3×3カーネルの行単位最適化（従来実装の全画素比較と実機計測で検証）。

## 補正・書き戻しだけの整数化（2026-11-28）

今回の変更範囲は、Sharpen / Edge detect / Embossの補正・クランプ・RGB565書き戻しのみです。
ESP-DSPの関数・係数・呼び出し回数、入力準備、作業領域、ほかのフィルタは変更していません。
DSPバックエンドとバッファAPIのファイルが変更前と同一であることも確認しました。

この3種類のDSP出力とキャッシュ値はfloatで正確に表せる整数です。
補正前にintへ変換し、整数の加減算・絶対値・クランプ後にRGB565へ詰めます。
途中値は数千以内に収まり、intの範囲を超えません。小数を含むGaussian blurには適用しません。

検証:

- 7画像×全6フィルタで変更前と全バイト一致（RGB565全65,536色を含む画像も使用）。
- 診断パス28ケースで同一出力。入力不変・区間合計≦全体時間を確認。
- AddressSanitizer / UndefinedBehaviorSanitizerで範囲外アクセスなし。正常時・確保失敗・DSPエラー時の作業領域解放を確認。
- `node $MODDABLE/tools/test-examples/index.js sim/moddable_six --example examples/piu/mandrill-filters`: 起動PASS。

同じModdable Six、SDKコミット`7e2eb11ff144396f1538296b72f045f9be2635a1`、ESP-IDF 6.1、ESP-DSP 1.8.2、debugビルドで計測しました。
アプリのディレクトリから実行:

```sh
mcconfig -dl -m -p esp32/moddable_six mandrillAutoTest=true
mcconfig -dl -m -p esp32/moddable_six mandrillAutoTest=true mandrillProfile=true
```

各試行は5秒安定化・5秒baseline・1秒間隔18回切り替え・5秒回復。
main VM Thread 1を選択し、約1.1秒間隔でinfo instrumentsを取得しました。
GT911 Workerの個別ヒープは未測定です。

### 通常処理の結果

| 対象 | 変更前の前試行 | 整数化後（各3回） |
| --- | ---: | ---: |
| Sharpen | 49 ms | 40 ms |
| Edge detect | 56–57 ms | 52 ms |
| Emboss | 71 ms | 69 ms |

Original 5 ms、Grayscale 9 ms。変更していないGaussian blurは今回は37 msで、前試行36 msに対し1 msの差がありました。
変更前後を交互に何度も書き込んだ測定ではなく、同条件の前試行との比較です。
特にエンボスの2 ms差は小さく、実行・ビルド配置・debug接続等の変動も考慮する必要があります。
作業領域は対象3種類とも16,344 bytesのままです。

通常試行は30応答・30個の異なるhistoryCount、完了は接続後約33.38秒。
境界1秒を除いたサンプル数はbaseline 4、負荷15、回復4です。

| 指標 | baseline | 切り替え中の観測範囲 | 回復後 |
| --- | ---: | ---: | ---: |
| Chunk used (bytes) | 9,980 | 10,564–15,068 | 15,068 |
| Slot used (bytes) | 12,928 | 13,088–14,368 | 14,368 |
| Stack used (bytes) | 976 | 1,440 | 976 |
| System bytes free (bytes) | 8,472,823 | 8,472,823 | 8,472,823 |

今回の通常試行もCPU指標が常に0%表示で、負荷の評価には使用しません。
GCの取得区間値は0。System bytes freeはPSRAM込みで、一時領域の確保・解放のピークは取り逃がし得ます。
JSヒープはGC後の回収を確認した値ではありません。

### 補正・書き戻しの内訳

診断試行も18回の完了、例外なし、30応答・30個の異なるhistoryCountを確認しました。
各対象フィルタを3回ずつ取得した結果です。

| 対象 | 変更前pack（前試行） | 整数化後pack | 整数化後prepare | 整数化後dsp | 整数化後total |
| --- | ---: | ---: | ---: | ---: | ---: |
| Sharpen | 31.207–31.371 ms | 21.553–21.560 ms | 6.859–6.883 ms | 11.938–11.951 ms | 40.849–40.852 ms |
| Edge detect | 27.439–27.466 ms | 22.040–22.072 ms | 18.541–18.596 ms | 11.902–11.958 ms | 52.998–53.034 ms |
| Emboss | 29.220–29.263 ms | 25.331–25.367 ms | 19.972–20.017 ms | 23.658–23.708 ms | 69.507–69.513 ms |

整数への変換回数は増えますが、floatの補正・比較・丸めを整数演算へ替えた結果、
今回の実機ではpackが各約9.7 ms、5.4 ms、3.9 ms短縮しました。
通常モードと診断モードは別試行で、時計読み取りとキャッシュ・debug等の影響があります。
作業領域を増やさず、画像一致も確認できたため、この変更を反映しました。

診断試行の境界除外後の資源サンプル数はbaseline 4、負荷15、回復4。

| 指標 | baseline | 切り替え中の観測範囲 | 回復後 |
| --- | ---: | ---: | ---: |
| Chunk used (bytes) | 10,020 | 11,624–26,880 | 26,880 |
| Slot used (bytes) | 12,912 | 13,248–16,464 | 16,464 |
| Stack used (bytes) | 976 | 1,440–1,504 | 976 |
| System bytes free (bytes) | 8,472,823 | 8,472,823 | 8,472,823 |

診断試行もCPUは全応答0%表示で、負荷比較には使用しません。原因調査は今回の整数化の範囲に含めていません。
GC区間値は取得分では0。JSヒープの回復・長時間の挙動は今回の評価対象ではありません。
両試行はdebug接続中の値であり、release性能やタップから描画完了までの応答時間を示しません。

元ログ・実行条件・送受信の単調時計時刻・解析結果:

- `/private/tmp/mandrill-integer-pack-device-normal.log`
- `/private/tmp/mandrill-integer-pack-device-normal-meta.json`
- `/private/tmp/mandrill-integer-pack-device-normal-events.jsonl`
- `/private/tmp/mandrill-integer-pack-device-normal-parsed.json`
- `/private/tmp/mandrill-integer-pack-device-profile-clean.log`
- `/private/tmp/mandrill-integer-pack-device-profile-clean-meta.json`
- `/private/tmp/mandrill-integer-pack-device-profile-clean-events.jsonl`
- `/private/tmp/mandrill-integer-pack-device-profile-clean-parsed.json`

`quit`で終了し、今回開始したデバッガ・通信プロセスが残っていないことを確認しました。
Guidance consulted: SDK AGENTS.md、既存の行畳み込み実装・計測コード・ESP-DSPの数値範囲。
No applicable Guide found: この補正・書き戻しの整数化（従来出力との全画素比較と実機計測で検証）。

## 7種類を追加し、全13種類へ拡張（2026-11-28）

追加したフィルタと固定パラメータ:

- Sepia: 整数係数のRGB変換（1000分率のセピア行列、四捨五入とクランプ）。
- Negative: RGB各色を255から減算。
- Threshold: 整数輝度が128以上なら白、それ未満なら黒。
- Posterize: RGB各色を4段階（0 / 85 / 170 / 255）へ変換後にRGB565保存。
- Sobel: 輝度にSobelのGx / Gyを適用し、`min(255,(abs(Gx)+abs(Gy)+2)/4)`を表示。
- Median: 各RGBチャネルの3×3中央値。画像端は最近傍の画素を複製。
- Mosaic: 12×12画素ごとのRGB平均。平均時に四捨五入。

追加処理は共通Cソース`extras.c`へ配置しました。Sobelだけは既存のplatforms別バックエンドを通じて
ESP32ではESP-DSPの行畳み込みを384回/画像実行します。その他の追加処理は通常のC実装です。
Sobelの一時領域5,448 bytes、Medianの一時領域1,746 bytesは終了時（エラーを含む）に解放します。
他の追加フィルタは動的作業領域を確保しません。

既存6種類の番号と処理を維持し、新しい7種類を後ろに追加しました。
画面の分母と自動切り替え回数はフィルタ数から計算し、13種類×3周=39回、合計約54秒としました。
自動切り替え中のタップは無効、終了後はタップ操作を再開できます。
`mandrillProfile=true`の内訳は既存4種類のみ。追加7種類は全体時間を出します。

### 検証

- 既存6種類は変更前C実装と全バイト一致。
- マンドリル、固定seedランダム、黒、白の4画像で、追加7種類が独立したPython参照計算と全バイト一致。
  Sobelは分離しない3×3カーネル、Medianはソート、Mosaicはブロック平均を基準として比較しました。
- 入力不変・不正mode拒否を確認。
- AddressSanitizer / UndefinedBehaviorSanitizerで範囲外アクセスなし。
  Sobel/Medianの確保失敗、Sobelの1本目・2本目のDSPエラーを注入して解放を確認。
- 実際のC出力を画像にし、追加7種類の外観を確認。確認画像は`/private/tmp/mandrill-extras-preview.png`。
- `node $MODDABLE/tools/test-examples/index.js sim/moddable_six --example examples/piu/mandrill-filters`: 起動PASS。
- 実機で全13種類を3周、39回切り替え、原画像への折り返しと完了マーカーを確認。例外・切断なし。

### 実機の処理時間

同じModdable Six実機、SDKコミット`7e2eb11ff144396f1538296b72f045f9be2635a1`、
ESP-IDF 6.1、ESP-DSP 1.8.2、debugビルドを使用。
アプリのディレクトリから`mcconfig -dl -m -p esp32/moddable_six mandrillAutoTest=true`を実行しました。
接続から約54.38秒で39回の完了。各追加フィルタを3回ずつ測定しました。

| 追加フィルタ | 実機処理時間（各3回） |
| --- | ---: |
| Sepia | 26 ms |
| Negative | 18 ms |
| Threshold | 21 ms |
| Posterize | 20 ms |
| Sobel | 34 ms |
| Median | 283 ms |
| Mosaic | 20 ms |

既存分はOriginal 5 ms、Grayscale 9 ms、Gaussian blur 37 ms、Sharpen 40 ms、Edge detect 52 ms、Emboss 69 msでした。
描画時間とタッチ遅延は含みません。Medianは非線形の近傍処理で、今回の追加分では最も時間がかかります。

### 資源使用量

main VM Thread 1を選択し、約1.1秒ごとにinfo instrumentsを取得。
49応答のうち、同じhistoryCountを再表示した1応答を除く48個を別サンプルとして扱いました。
各フェーズの最初の1秒を除外した表の集計数はbaseline 4、負荷33、回復4です。
GT911 Workerの個別ヒープは未測定です。

| 指標 | baseline | 切り替え中の観測範囲 | 回復後 |
| --- | ---: | ---: | ---: |
| Chunk used (bytes) | 11,336 | 12,000–23,428 | 23,744 |
| Slot used (bytes) | 13,248 | 13,408–16,288 | 16,368 |
| Stack used (bytes) | 976 | 1,472 | 976 |
| System bytes free (bytes) | 8,472,823 | 8,472,823 | 8,472,823 |

CPUは既知の常時0表示のため、負荷の評価には使いません。
GCの取得区間値は0。JSヒープの増分はGC後の回収を確認していません。
システム空きメモリはPSRAM込みで、一時領域の瞬間ピークは約1秒周期では捉えられないことがあります。
これはdebug接続中の結果で、release性能や長時間のリーク不存在は保証しません。

元ログ・実行条件・送受信の単調時計時刻・解析結果:

- `/private/tmp/mandrill-expanded-device-normal.log`
- `/private/tmp/mandrill-expanded-device-normal-meta.json`
- `/private/tmp/mandrill-expanded-device-normal-events.jsonl`
- `/private/tmp/mandrill-expanded-device-normal-parsed.json`

Guidance consulted: SDK AGENTS.md、Time Guide、manifest modules、既存ESP-DSP行畳み込みとXSバッファ連携。
No applicable Guide found: 追加7種類の画像フィルタ（独立した参照計算、sanitizer、実機の反復実行で検証）。

検証後は同じディレクトリで`mcconfig -dl -m -p esp32/moddable_six`を実行し、
通常のタップ操作版を書き込みました。生成された設定で自動切り替え・内訳計測がともにfalseであること、
mainとGT911 Workerの接続および原画像の表示処理が例外なく起動することを確認しました。
通常版のログは`/private/tmp/mandrill-expanded-manual.log`。
終了時はquitを送り、今回開始した通信・デバッガプロセスが残っていないことを確認しました。
