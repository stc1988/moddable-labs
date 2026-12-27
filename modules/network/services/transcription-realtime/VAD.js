// End an utterance after sustained quiet. Measure duration in samples,
// independent of the microphone callback interval.
export default class VAD {
  constructor(sampleRate, { threshold = 300, silenceMs = 500 } = {}) {
    this.threshold = threshold;
    this.limit = Math.ceil((sampleRate * silenceMs) / 1000);
    this.reset();
  }

  reset() {
    this.speaking = false;
    this.quiet = 0;
  }

  update(samples) {
    let sum = 0;
    for (const sample of samples) sum += Math.abs(sample);
    if (sum > this.threshold * samples.length) {
      this.speaking = true;
      this.quiet = 0;
    } else if (this.speaking) {
      this.quiet += samples.length;
      return this.quiet >= this.limit;
    }
    return false;
  }
}
