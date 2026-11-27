#include <math.h>
#include <stddef.h>
#include <stdint.h>
#if ESP32
#include "dsps_fft2r.h"
#endif

#define FFT_SIZE 512
#define BANDS 32
/* 170 * (24000 / 512) = 7968.75 Hz. */
#define MAX_BIN 170
#define PI 3.14159265358979323846f

/* Single XS caller; reusable workspace avoids allocating on every frame and
 * keeps the FFT arrays off the embedded task's stack. Not reentrant. */
static float window[FFT_SIZE];
#if ESP32
static float fft[FFT_SIZE * 2] __attribute__((aligned(16)));
static int32_t initializationStatus;
#else
static float real[FFT_SIZE], imaginary[FFT_SIZE];
static float cosine[FFT_SIZE / 2], sine[FFT_SIZE / 2];
#endif
static int initialized;
static int edges[BANDS + 1];

int32_t spectrumAnalyze(int16_t *samples, float *levels)
{
	if (!initialized) {
		for (int i = 0; i < FFT_SIZE; i++)
			window[i] = 0.5f - 0.5f * cosf(2 * PI * i / FFT_SIZE);
#if ESP32
		/* ESP-DSP owns the shared FFT tables for the application's lifetime. */
		initializationStatus = dsps_fft2r_init_fc32(NULL, FFT_SIZE);
#else
		for (int i = 0; i < FFT_SIZE / 2; i++) {
			cosine[i] = cosf(-2 * PI * i / FFT_SIZE);
			sine[i] = sinf(-2 * PI * i / FFT_SIZE);
		}
#endif
		edges[0] = 1;
		for (int i = 1; i < BANDS; i++) {
			int edge = (int)roundf(powf((float)MAX_BIN, (float)i / BANDS));
			edges[i] = edge > edges[i - 1] ? edge : edges[i - 1] + 1;
		}
		edges[BANDS] = MAX_BIN + 1;
		initialized = 1;
	}

#if ESP32
	if (initializationStatus != ESP_OK)
		return initializationStatus;
	/* Another component may have initialized a smaller shared table. */
	if (!dsps_fft2r_initialized || dsps_fft_w_table_size < FFT_SIZE)
		return ESP_ERR_DSP_PARAM_OUTOFRANGE;
#endif

	float mean = 0;
	for (int i = 0; i < FFT_SIZE; i++) mean += samples[i];
	mean /= FFT_SIZE;
#if ESP32
	for (int i = 0; i < FFT_SIZE; i++) {
		fft[2 * i] = ((samples[i] - mean) / 32768.0f) * window[i];
		fft[2 * i + 1] = 0;
	}
	int32_t status = dsps_fft2r_fc32(fft, FFT_SIZE);
	if (status != ESP_OK)
		return status;
	status = dsps_bit_rev_fc32(fft, FFT_SIZE);
	if (status != ESP_OK)
		return status;
#else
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
#endif

	/* Approximately logarithmic bands, with at least one FFT bin each.
	 * Excludes DC. Peak amplitude, Hann compensated.
	 * dBFS here is per-bin amplitude, not calibrated sound pressure (SPL). */
	for (int band = 0; band < BANDS; band++) {
		float peak = 0;
		for (int bin = edges[band]; bin < edges[band + 1]; bin++) {
#if ESP32
			float re = fft[2 * bin], im = fft[2 * bin + 1];
#else
			float re = real[bin], im = imaginary[bin];
#endif
			float power = re * re + im * im;
			if (bin == FFT_SIZE / 2) power *= 0.25f;
			if (power > peak) peak = power;
		}
		float db = 10 * log10f(fmaxf(peak / (128.0f * 128.0f), 1e-8f));
		levels[band] = fminf(0, fmaxf(-80, db));
	}
	return 0;
}
