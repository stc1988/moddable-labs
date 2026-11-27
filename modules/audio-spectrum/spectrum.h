#ifndef AUDIO_SPECTRUM_H
#define AUDIO_SPECTRUM_H

#include <math.h>
#include <stdint.h>

#define FFT_SIZE 512
#define BANDS 32
/* 170 * (24000 / 512) = 7968.75 Hz. */
#define MAX_BIN 170
#define PI 3.14159265358979323846f

/* Shared by the selected backend; workspace is reused, not reentrant. */
static float window[FFT_SIZE];
static int edges[BANDS + 1];

static void spectrumInitialize(void)
{
	for (int i = 0; i < FFT_SIZE; i++)
		window[i] = 0.5f - 0.5f * cosf(2 * PI * i / FFT_SIZE);
	edges[0] = 1;
	for (int i = 1; i < BANDS; i++) {
		int edge = (int)roundf(powf((float)MAX_BIN, (float)i / BANDS));
		edges[i] = edge > edges[i - 1] ? edge : edges[i - 1] + 1;
	}
	edges[BANDS] = MAX_BIN + 1;
}

static float spectrumMean(const int16_t *samples)
{
	float mean = 0;
	for (int i = 0; i < FFT_SIZE; i++) mean += samples[i];
	return mean / FFT_SIZE;
}

/* Approximately logarithmic bands, with at least one FFT bin each.
 * Excludes DC. Peak amplitude, Hann compensated.
 * dBFS here is per-bin amplitude, not calibrated sound pressure (SPL).
 * stride is 1 for split arrays and 2 for interleaved complex data. */
static void spectrumLevels(const float *real, const float *imaginary, int stride, float *levels)
{
	for (int band = 0; band < BANDS; band++) {
		float peak = 0;
		for (int bin = edges[band]; bin < edges[band + 1]; bin++) {
			float re = real[bin * stride], im = imaginary[bin * stride];
			float power = re * re + im * im;
			if (bin == FFT_SIZE / 2) power *= 0.25f;
			if (power > peak) peak = power;
		}
		float db = 10 * log10f(fmaxf(peak / (128.0f * 128.0f), 1e-8f));
		levels[band] = fminf(0, fmaxf(-80, db));
	}
}

#endif
