#include "../filters-platform.h"
#include <time.h>

uint64_t mandrillMicroseconds(void)
{
	struct timespec now;
	clock_gettime(CLOCK_MONOTONIC, &now);
	return (uint64_t)now.tv_sec * 1000000 + now.tv_nsec / 1000;
}

int32_t mandrillConvolveRow(const float *input, int count, const float kernel[3], float *output)
{
	for (int n = 0; n < count + 2; n++) {
		float value = 0;
		for (int k = 0; k < 3; k++) {
			int x = n - k;
			if (x >= 0 && x < count) value += input[x] * kernel[k];
		}
		output[n] = value;
	}
	return 0;
}

int32_t mandrillGaussianHorizontal(const float *input, int count, float *output)
{
	static const float kernel[3] = {0.25f, 0.5f, 0.25f};
	return mandrillConvolveRow(input, count, kernel, output);
}
