import "piu/MC";
import AudioSpectrum from "audio-spectrum";
import config from "mc/config";

const spectrum = new AudioSpectrum({
  sensitivityDb: config.spectrumSensitivityDb ?? 0,
});
spectrum.start();
const shown = new Float32Array(32);
const peaks = new Float32Array(32);
const holds = new Float32Array(32);
// Precompute the palette; no per-frame color allocation.
const colors = Array.from({ length: 32 }, (_, i) =>
  rgb(
    Math.round(64 + i * 5.7),
    Math.round(220 - i * 3.5),
    Math.round(240 - i * 2.5),
  ),
);
shown.fill(0);

const textStyle = new Style({
  font: "semibold 16px Open Sans",
  color: "#94a3b8",
});
const background = new Skin({ fill: "#0b1220" });

class SpectrumBehavior extends Behavior {
  #lastTime;

  onDisplaying(port) {
    port.interval = 33;
    this.#lastTime = port.time;
    port.start();
  }
  onTimeChanged(port) {
    const elapsed = port.time - this.#lastTime;
    this.#lastTime = port.time;
    if (elapsed <= 0) return;
    const values = spectrum.sample(elapsed);
    for (let i = 0; i < 32; i++) {
      const target = values[i];
      const weight = 1 - (target > shown[i] ? 0.15 : 0.84) ** (elapsed / 33);
      shown[i] += (target - shown[i]) * weight;
      if (shown[i] >= peaks[i]) {
        peaks[i] = shown[i];
        holds[i] = 396;
      } else {
        const fallingTime = Math.max(0, elapsed - holds[i]);
        holds[i] = Math.max(0, holds[i] - elapsed);
        peaks[i] = Math.max(shown[i], peaks[i] - 0.018 * fallingTime / 33);
      }
    }
    port.invalidate();
  }
  onDraw(port) {
    port.fillColor("#080c18", 0, 0, 320, 240);
    port.drawString("SPECTRUM", textStyle, "#edf4ff", 16, 12);
    port.fillColor("#4ee2b3", 235, 19, 5, 5);
    port.drawString("LIVE MIC", textStyle, "#8594ad", 247, 12);
    port.fillColor("#1c263a", 16, 42, 288, 1);
    for (let row = 0; row < 4; row++)
      port.fillColor("#141e30", 16, 60 + row * 40, 288, 1);
    for (let i = 0; i < 32; i++) {
      const x = 17 + i * 9;
      const height = Math.round(shown[i] * 144);
      port.fillColor("#172136", x, 199, 6, 2);
      if (height > 0) {
        port.fillColor(colors[i], x, 200 - height, 6, height);
      }
    }
    // One horizontal notch per row, shared by all bars: bounded command count
    // even when every band reaches full height.
    for (let y = 198; y > 56; y -= 7) port.fillColor("#080c18", 17, y, 285, 1);
    for (let i = 0; i < 32; i++) {
      if (peaks[i] > 0.02)
        port.fillColor(
          "#e1eaff",
          17 + i * 9,
          198 - Math.round(peaks[i] * 144),
          6,
          2,
        );
    }
    port.drawString("BASS", textStyle, "#60748e", 16, 214);
    port.drawString("MID", textStyle, "#60748e", 141, 214);
    port.drawString("TREBLE", textStyle, "#60748e", 249, 214);
  }
}

const app = new Application(null, {
  skin: background,
  contents: [
    new Port(null, {
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
      Behavior: SpectrumBehavior,
    }),
  ],
  touchCount: 0,
  pixels: 320 * 8,
  // Piu commands and Poco's display list are separate buffers.
  commandListLength: 8192,
  displayListLength: 16384,
});

export default app;
