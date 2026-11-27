import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const load = (path) =>
  readFileSync(new URL(path, import.meta.url), "utf8")
    .replace(/^import .*;$/gm, "")
    .replace(/export default class /g, "class ")
    .replace("export default app;", "");
const analyzerSource = load(
  "../../../../../modules/audio-spectrum/analyzer.js",
);
const microphoneSource = load(
  "../../../../../modules/audio-spectrum/microphone.js",
);
const source = load("../main.js");
const frameCopies = [];
const readSizes = [];
let calls = 0;
let closed = 0;
let input;
let fftStatus = 0;
class NativeStub {}
const context = vm.createContext({
  config: {},
  FFI: class {
    spectrumAnalyze(buffer, output) {
      calls++;
      frameCopies.push(new Uint8Array(buffer).slice());
      new Float32Array(output).fill(-40);
      return fftStatus;
    }
  },
  AudioIn: class {
    constructor(options) {
      this.options = options;
      input = this;
    }
    start() {}
    stop() {}
    close() {
      closed++;
    }
    read(view) {
      readSizes.push(view.byteLength);
      view.set(this.bytes.subarray(this.offset, this.offset + view.length));
      this.offset += view.length;
      if (this.bias) {
        const samples = new Int16Array(view.buffer, view.byteOffset, view.byteLength / 2);
        const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length;
        for (let i = 0; i < samples.length; i++) samples[i] -= mean;
      }
    }
    push(bytes) {
      this.bytes = bytes;
      this.offset = 0;
      this.options.onReadable.call(this, bytes.length);
    }
  },
  Style: NativeStub,
  Skin: NativeStub,
  Behavior: NativeStub,
  Port: NativeStub,
  Application: class {
    constructor(_, options) {
      this.options = options;
    }
  },
  rgb: (r, g, b) => (r << 16) | (g << 8) | b,
});
vm.runInContext(analyzerSource, context);
vm.runInContext(microphoneSource, context);
vm.runInContext(source, context);
const run = (code) => vm.runInContext(code, context);
assert.equal(run("spectrum.sample()[0]"), 0);
// Arbitrary chunk boundaries must not mix a partial frame into the FFT.
input.push(new Uint8Array(600).fill(1));
run("spectrum.sample()");
assert.equal(calls, 0);
input.push(new Uint8Array(600).fill(2));
run("spectrum.sample()");
assert.equal(calls, 1);
assert.ok(frameCopies[0].slice(0, 600).every((byte) => byte === 1));
assert.ok(frameCopies[0].slice(600).every((byte) => byte === 2));
input.push(new Uint8Array(2048).fill(3));
run("spectrum.sample()");
assert.equal(calls, 2);
assert.ok(frameCopies[1].every((byte) => byte === 3));
assert.deepEqual(readSizes, [600, 600, 2048]);
input.push(new Uint8Array(4096).fill(4));
run("spectrum.sample()");
assert.ok(frameCopies.at(-1).every((byte) => byte === 4));
assert.equal(readSizes.at(-1), 4096);
// Model ESP32's per-read DC removal when one notification crosses an FFT edge.
run("spectrum.stop(); spectrum.start()");
input.bias = true;
input.push(new Uint8Array(600));
const tone = Int16Array.from({ length: 512 }, (_, i) =>
  Math.round(16384 * Math.sin(2 * Math.PI * i / 512)),
);
input.push(new Uint8Array(tone.buffer));
run("spectrum.sample()");
const correctedFrame = new Int16Array(frameCopies.at(-1).buffer);
assert.ok(correctedFrame.slice(0, 300).every((sample) => sample === 0));
assert.deepEqual([...correctedFrame.slice(300)], [...tone.slice(0, 212)]);
assert.deepEqual(readSizes.slice(-2), [600, 1024]);
input.bias = false;
run("spectrum.stop()");
assert.equal(run("spectrum.sample()[0]"), 0);
run("spectrum.start(); spectrum.close(); spectrum.close()");
assert.equal(closed, 1);
assert.throws(() => run("spectrum.sample()"), /closed/);
assert.throws(() => run("spectrum.start()"), /closed/);
console.log("PASS: partial frames, latest frame, stop/restart, and close");

run("const analyzer = new SpectrumAnalyzer();");
fftStatus = -1;
assert.throws(() => run("analyzer.analyze(new ArrayBuffer(1024))"), /analysis failed/);
fftStatus = 0;
assert.throws(() => run("analyzer.analyze(new ArrayBuffer(100))"), /1024/);
assert.throws(() => run("analyzer.sample(0)"), /elapsed/);
run("analyzer.levels.fill(-70)");
for (let tick = 0; tick < 300; tick++) run("analyzer.sample()");
assert.equal(run("analyzer.gainDb"), 0);
assert.equal(run("analyzer.values[31]"), 0);
run("analyzer.levels.fill(-50); analyzer.sample()");
assert.ok(run("analyzer.gainDb > 0 && analyzer.gainDb < 1"));
for (let tick = 0; tick < 300; tick++) run("analyzer.sample()");
assert.ok(
  run("analyzer.gainDb <= 24 && analyzer.values[31] > analyzer.values[0]"),
);
run("analyzer.levels.fill(-6)");
for (let tick = 0; tick < 120; tick++) run("analyzer.sample()");
assert.ok(run("analyzer.gainDb < 0.001"));
run("analyzer.reset()");
assert.equal(run("analyzer.sample()[31]"), 0);
// Device sensitivity remains effective after AGC settles.
run(`
  const mac = new SpectrumAnalyzer();
  const device = new SpectrumAnalyzer({ sensitivityDb: -10 });
  mac.levels.fill(-40); device.levels.fill(-40);
  for (let i = 0; i < 300; i++) { mac.sample(); device.sample(); }
`);
assert.ok(
  run("Math.abs(mac.values[16] - device.values[16] - 10 / 60) < 0.001"),
);
// Different display update rates should produce the same gain after equal time.
run(`
  const fast = new SpectrumAnalyzer(); const slow = new SpectrumAnalyzer();
  fast.levels.fill(-50); slow.levels.fill(-50);
  for (let i = 0; i < 100; i++) fast.sample(33);
  for (let i = 0; i < 50; i++) slow.sample(66);
`);
assert.ok(run("Math.abs(fast.gainDb - slow.gainDb) < 0.00001"));
console.log(
  "PASS: noise gate, gain, treble boost, sensitivity, and update rates",
);
// Exercise the actual Piu behavior with delayed and duplicate clock ticks.
run(`
  let sampledElapsed;
  const displayValues = new Float32Array(32);
  spectrum.sample = elapsed => { sampledElapsed = elapsed; return displayValues; };
  const behavior = new SpectrumBehavior();
  const clock = { time: 100, start() {}, invalidate() {} };
  behavior.onDisplaying(clock);
  shown.fill(0); peaks.fill(1); holds.fill(396);
  clock.time += 330;
  behavior.onTimeChanged(clock);
`);
assert.equal(run("sampledElapsed"), 330);
assert.equal(run("holds[0]"), 66);
assert.equal(run("peaks[0]"), 1);
run("clock.time += 132; behavior.onTimeChanged(clock)");
assert.equal(run("holds[0]"), 0);
assert.ok(run("Math.abs(peaks[0] - 0.964) < 0.000001"));
run("behavior.onTimeChanged(clock)");
assert.equal(run("sampledElapsed"), 132);
run(`
  function showAfter(step, target, initial) {
    const behavior = new SpectrumBehavior();
    const clock = { time: 0, start() {}, invalidate() {} };
    behavior.onDisplaying(clock);
    shown.fill(initial); peaks.fill(initial); holds.fill(0);
    displayValues.fill(target);
    for (let t = step; t <= 330; t += step) {
      clock.time = t;
      behavior.onTimeChanged(clock);
    }
    return shown[0];
  }
`);
for (const [target, initial] of [[1, 0], [0, 1]]) {
  assert.ok(run(`Math.abs(showAfter(33, ${target}, ${initial}) -
    showAfter(66, ${target}, ${initial})) < 0.000001`));
}
console.log("PASS: per-notification DC correction and elapsed-time display updates");
const commands = run(`
  shown.fill(1); peaks.fill(1);
  let count = 0;
  new SpectrumBehavior().onDraw({
    fillColor(color, x, y, w, h) {
      if (w <= 0 || h <= 0) throw new Error("invalid rectangle");
      count++;
    },
    drawString() { count++; },
  });
  count;
`);
assert.ok(commands <= 140, `Too many drawing commands: ${commands}`);
assert.ok(run("app.options.commandListLength >= 8192"));
console.log(`PASS: maximum-height bars use ${commands} drawing commands`);
