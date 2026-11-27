#include "../spectrum.h"

/* Single XS caller; keep the FFT workspace off the embedded task's stack. */
static float real[FFT_SIZE], imaginary[FFT_SIZE];
static float cosine[FFT_SIZE / 2], sine[FFT_SIZE / 2];
static int initialized;

int32_t spectrumAnalyze(int16_t *samples, float *levels)
{
	if (!initialized) {
		spectrumInitialize();
		for (int i = 0; i < FFT_SIZE / 2; i++) {
			cosine[i] = cosf(-2 * PI * i / FFT_SIZE);
			sine[i] = sinf(-2 * PI * i / FFT_SIZE);
		}
		initialized = 1;
	}
	float mean = spectrumMean(samples);
	for (int i = 0, j = 0; i < FFT_SIZE; i++) {
		real[j] = ((samples[i] - mean) / 32768.0f) * window[i];
		imaginary[j] = 0;
		int bit = FFT_SIZE >> 1;
		while (j & bit) { j ^= bit; bit >>= 1; }
		j ^= bit;
	}
	for (int length = 2; length <= FFT_SIZE; length <<= 1) {
		int half = length / 2, step = FFT_SIZE / length;
		for (int base = 0; base < FFT_SIZE; base += length) {
			for (int j = 0; j < half; j++) {
				int a = base + j, b = a + half, k = j * step;
				float r = real[b] * cosine[k] - imaginary[b] * sine[k];
				float im = real[b] * sine[k] + imaginary[b] * cosine[k];
				real[b] = real[a] - r;
				imaginary[b] = imaginary[a] - im;
				real[a] += r;
				imaginary[a] += im;
			}
		}
	}
	spectrumLevels(real, imaginary, 1, levels);
	return 0;
}
