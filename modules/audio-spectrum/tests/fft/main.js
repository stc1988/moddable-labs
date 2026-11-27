import SpectrumAnalyzer from "audio-spectrum/analyzer";

const analyzer = new SpectrumAnalyzer();
const pcm = new Int16Array(512);
const edges = [1];
for (let i = 1; i < 32; i++)
  edges.push(Math.max(edges[i - 1] + 1, Math.round(170 ** (i / 32))));
edges.push(171);

function check(condition, message) {
  if (!condition) throw new Error(message);
}

for (const dc of [0, 10000, -32768, 32767]) {
  pcm.fill(dc);
  check(analyzer.analyze(pcm.buffer).every(value => value === -80), "DC rejection");
}

for (const amplitude of [16384, 4096]) {
  for (const bin of [4, 16, 64, 128, 169]) {
    for (let i = 0; i < 512; i++)
      pcm[i] = Math.round(amplitude * Math.sin(2 * Math.PI * bin * i / 512 + 0.37));
    const levels = analyzer.analyze(pcm.buffer);
    let peak = 0;
    for (let i = 1; i < 32; i++) if (levels[i] > levels[peak]) peak = i;
    check(edges[peak] <= bin && bin < edges[peak + 1], `wrong band for bin ${bin}`);
    check(Math.abs(levels[peak] - 20 * Math.log10(amplitude / 32768)) < 0.02,
      `wrong dBFS for bin ${bin}: ${levels[peak]}`);
  }
}

for (let i = 0; i < 512; i++)
  pcm[i] = Math.round(16384 * Math.sin(2 * Math.PI * 220 * i / 512));
check(analyzer.analyze(pcm.buffer).every(value => value < -70), "out-of-range tone");

// Independent direct DFT checks all bands, including off-bin leakage and DC.
for (let i = 0; i < 512; i++)
  pcm[i] = Math.round(2000 + 8000 * Math.sin(2 * Math.PI * 13.4 * i / 512)
    + 4000 * Math.cos(2 * Math.PI * 91.7 * i / 512));
const mean = pcm.reduce((sum, value) => sum + value, 0) / 512;
const levels = analyzer.analyze(pcm.buffer);
for (let band = 0; band < 32; band++) {
  let peak = 0;
  for (let bin = edges[band]; bin < edges[band + 1]; bin++) {
    let re = 0, im = 0;
    for (let i = 0; i < 512; i++) {
      const value = (pcm[i] - mean) / 32768 * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / 512));
      const angle = 2 * Math.PI * bin * i / 512;
      re += value * Math.cos(angle);
      im -= value * Math.sin(angle);
    }
    peak = Math.max(peak, re * re + im * im);
  }
  const expected = Math.min(0, Math.max(-80, 10 * Math.log10(Math.max(peak / 16384, 1e-8))));
  check(Math.abs(levels[band] - expected) < 0.05,
    `DFT mismatch band ${band}: ${levels[band]} vs ${expected}`);
}
trace("PASS: audio-spectrum FFT (DC, tones, amplitude, range, direct DFT)\n");
