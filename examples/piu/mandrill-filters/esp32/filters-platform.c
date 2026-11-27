#include "../filters-platform.h"
#include "dsps_conv.h"
#include "esp_timer.h"

int32_t mandrillConvolveRow(const float *input, int count, const float kernel[3], float *output)
{
	return dsps_conv_f32(input, count, kernel, 3, output);
}

uint64_t mandrillMicroseconds(void)
{
	return (uint64_t)esp_timer_get_time();
}

int32_t mandrillGaussianHorizontal(const float *input, int count, float *output)
{
	static const float kernel[3] = {0.25f, 0.5f, 0.25f};
	return mandrillConvolveRow(input, count, kernel, output);
}
