#include "../spectrum.h"
#include <stddef.h>
#include "dsps_fft2r.h"

static float fft[FFT_SIZE * 2] __attribute__((aligned(16)));
static int initialized;
static int32_t initializationStatus;

int32_t spectrumAnalyze(int16_t *samples, float *levels)
{
	if (!initialized) {
		spectrumInitialize();
		/* ESP-DSP owns the shared FFT tables for the application's lifetime. */
		initializationStatus = dsps_fft2r_init_fc32(NULL, FFT_SIZE);
		initialized = 1;
	}
	if (initializationStatus != ESP_OK)
		return initializationStatus;
	/* Another component may have initialized a smaller shared table. */
	if (!dsps_fft2r_initialized || dsps_fft_w_table_size < FFT_SIZE)
		return ESP_ERR_DSP_PARAM_OUTOFRANGE;

	float mean = spectrumMean(samples);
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
	spectrumLevels(fft, fft + 1, 2, levels);
	return 0;
}
