#ifndef MANDRILL_FILTERS_PLATFORM_H
#define MANDRILL_FILTERS_PLATFORM_H

#include <stdint.h>

/* Selected by manifest platforms; returns zero on success. */
int32_t mandrillConvolveRow(const float *input, int count, const float kernel[3], float *output);
/* output must hold count + 2 floats (full convolution with 3 taps). */
int32_t mandrillGaussianHorizontal(const float *input, int count, float *output);
uint64_t mandrillMicroseconds(void);

#endif
