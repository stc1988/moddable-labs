import AudioTranscription from "AudioTranscription";
import config from "mc/config";
import {} from "piu/MC";
import Provider from "provider";
import Transcript from "transcript";
import AudioInput from "transcription/input";

const ink = "#101921";
const paper = "#F0F5F8";
const mint = "#66E5BE";
const muted = "#9EB2C1";
const panel = "#233543";
const small = new Style({ font: "500 14px MPLUS1", horizontal: "left" });
const body = new Style({ font: "500 19px MPLUS1", horizontal: "left" });
const action = new Style({ font: "500 17px MPLUS1", horizontal: "center" });

class ScreenBehavior extends Behavior {
  onCreate(port, model) {
    this.model = model;
    this.status = "接続中";
    this.ready = false;
  }

  onDisplaying(port) {
    if (!config.api_key) {
      this.status = "デモ";
      this.model.update("音声の文字起こしを始めます。", false);
      this.model.update("緑の文字が認識中の内容です", true);
      this.ready = true;
      port.invalidate();
      return;
    }
    this.connect(port);
  }

  connect(port) {
    this.failed = false;
    this.status = "接続中";
    port.invalidate();
    const stt = new AudioTranscription({
      provider: Provider,
      input: AudioInput,
      apiKey: config.api_key,
      language: "ja",
      vad: true,
      onReady() {
        trace("Listening...\n");
        port.defer("listening");
      },
      onTranscript(text, partial, id) {
        trace(`${partial ? "Partial" : "Final"}: ${text}\n`);
        port.defer("transcribe", text, partial, id);
      },
      onCommit() {
        port.defer("committed");
      },
      onError(error) {
        port.defer("fail", error.message);
      },
    });
    this.stt = stt;
    try {
      stt.start();
    } catch (error) {
      this.fail(port, error.message);
    }
  }

  listening(port) {
    this.ready = true;
    this.status = "録音中";
    port.invalidate();
  }

  committed(port) {
    this.waiting = true;
    port.invalidate();
  }

  transcribe(port, text, partial, id) {
    this.model.update(text, partial, id);
    if (!partial) this.waiting = false;
    port.invalidate();
  }

  fail(port, message) {
    trace(`${message}\n`);
    this.ready = false;
    this.failed = true;
    this.waiting = false;
    this.status = "接続エラー";
    this.model.entries = this.model.entries.filter((entry) => !entry.partial);
    port.invalidate();
  }

  onUndisplaying() {
    this.stt?.close();
  }

  onTouchBegan(port, id, x, y) {
    this.origin = y;
    this.offset = this.model.offset;
    this.button = y >= 192 && x >= 164;
  }

  onTouchMoved(port, id, x, y) {
    if (this.origin >= 192) return;
    this.model.offset = this.offset + Math.round((y - this.origin) / 25);
    port.invalidate();
  }

  onTouchEnded(port, id, x, y) {
    if (!this.button || y < 192 || x < 164) return;
    if (this.model.offset) this.model.offset = 0;
    else if (this.failed) this.connect(port);
    else if (this.ready && !this.waiting && this.model.pending) {
      if (this.stt) this.stt.commit();
      else this.transcribe(port, this.model.entries.at(-1).text, false);
    }
    port.invalidate();
  }

  onDraw(port) {
    const model = this.model;
    const rows = model.lines((ch) => port.measureString(ch, body).width, 288);
    const accent = this.failed ? "#FF9987" : mint;
    port.fillColor(ink, 0, 0, 320, 240);
    for (const [i, height] of [6, 12, 18, 10, 6].entries())
      port.fillColor(accent, 14 + i * 4, 18 - height / 2, 2, height);
    port.drawString(this.status, small, accent, 42, 7);
    port.drawString(config.service, small, muted, 223, 7);
    port.fillColor(panel, 14, 35, 292, 1);
    if (!rows.length)
      port.drawString(
        this.failed
          ? "接続を確認してください"
          : this.ready
            ? "話しかけてください"
            : "接続しています…",
        body,
        muted,
        16,
        87,
      );
    for (const [i, row] of rows.entries())
      port.drawString(
        row.text,
        body,
        row.partial ? mint : paper,
        16,
        39 + i * 25,
      );
    port.fillColor(panel, 0, 192, 320, 48);
    port.drawString(`確定済み  ${model.count} 件`, small, paper, 16, 205);
    const enabled =
      model.offset ||
      this.failed ||
      (this.ready && model.pending && !this.waiting);
    const label = model.offset
      ? "最新へ"
      : this.failed
        ? "再接続"
        : this.waiting
          ? "確定中…"
          : "確定";
    port.fillColor(enabled ? accent : "#344958", 164, 192, 156, 48);
    port.drawString(
      label,
      action,
      enabled ? ink : muted,
      242 - Math.round(port.measureString(label, action).width / 2),
      202,
    );
  }
}

const App = Application.template(($) => ({
  contents: [
    Port($, {
      left: 0,
      top: 0,
      width: 320,
      height: 240,
      active: true,
      Behavior: ScreenBehavior,
    }),
  ],
}));

export default function () {
  return new App(new Transcript(), {
    displayListLength: 8192,
    commandListLength: 8192,
    touchCount: 1,
  });
}
