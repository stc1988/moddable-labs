#ifndef MANDRILL_EXTRAS_H
#define MANDRILL_EXTRAS_H

#include <stdint.h>

/* Modes 6..12: sepia, negative, threshold, posterize, Sobel, median, mosaic. */
int32_t mandrillExtraFilter(const uint8_t *source, uint8_t *destination, int mode);

#endif
