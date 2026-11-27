#include "xsmc.h"
#include <stdint.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#include "filters-platform.h"
#include "extras.h"

#define SIDE 192
/* Planar float rows include replicated left/right pixels. Convert each source
 * pixel once, then reuse it for all overlapping 3x3 neighborhoods.
 */
typedef struct {
	float channels[3][SIDE + 2];
} DecodedRow;

typedef struct {
	DecodedRow rows[3];
} RowCache;

static void decodeRow(const uint8_t *src, int y, DecodedRow *row)
{
	src += y * SIDE * 2;
	for (int x = 0; x < SIDE; x++) {
		unsigned pixel = ((unsigned)src[2 * x] << 8) | src[2 * x + 1];
		int r = pixel >> 11, g = (pixel >> 5) & 63, b = pixel & 31;
		row->channels[0][x + 1] = (r << 3) | (r >> 2);
		row->channels[1][x + 1] = (g << 2) | (g >> 4);
		row->channels[2][x + 1] = (b << 3) | (b >> 2);
	}
	for (int c = 0; c < 3; c++) {
		row->channels[c][0] = row->channels[c][1];
		row->channels[c][SIDE + 1] = row->channels[c][SIDE];
	}
}

static void initializeRows(const uint8_t *src, RowCache *cache)
{
	decodeRow(src, 0, &cache->rows[0]);
	cache->rows[1] = cache->rows[0];
	decodeRow(src, 1, &cache->rows[2]);
}

static void advanceRows(const uint8_t *src, RowCache *cache, int y)
{
	if (y + 1 >= SIDE) return;
	DecodedRow *next = &cache->rows[y % 3];
	if (y + 2 < SIDE) decodeRow(src, y + 2, next);
	else *next = cache->rows[(y + 2) % 3];
}

/* Gaussian [1 2 1]^T [1 2 1] / 16 is separable. Keep intermediate
 * values in floating point, with no rounding until the final RGB565 output.
 * Exactly representable quarter/sixteenth values preserve the 3x3 result.
 */
static int32_t gaussianFilter(const uint8_t *src, uint8_t *dst, double *times)
{
	typedef struct {
		RowCache cache;
		float vertical[3][SIDE + 2];
		float horizontal[3][SIDE + 4];
	} Scratch;
	uint64_t start = times ? mandrillMicroseconds() : 0;
	Scratch *scratch = malloc(sizeof(Scratch));
	if (!scratch) return -2;
	if (times) times[0] = times[1] = times[2] = 0;
	int status = 0;
	for (int y = 0; y < SIDE; y++) {
		uint64_t t0 = times ? mandrillMicroseconds() : 0;
		if (y == 0) initializeRows(src, &scratch->cache);
		else advanceRows(src, &scratch->cache, y - 1);
		const DecodedRow *top = &scratch->cache.rows[y % 3];
		const DecodedRow *middle = &scratch->cache.rows[(y + 1) % 3];
		const DecodedRow *bottom = &scratch->cache.rows[(y + 2) % 3];
		for (int c = 0; c < 3; c++) {
			for (int x = 0; x < SIDE + 2; x++) {
				scratch->vertical[c][x] = (top->channels[c][x] +
					2 * middle->channels[c][x] + bottom->channels[c][x]) * 0.25f;
			}
		}
		uint64_t t1 = times ? mandrillMicroseconds() : 0;
		for (int c = 0; c < 3; c++) {
			status = mandrillGaussianHorizontal(scratch->vertical[c], SIDE + 2, scratch->horizontal[c]);
			if (status) goto cleanup;
		}
		uint64_t t2 = times ? mandrillMicroseconds() : 0;
		for (int x = 0; x < SIDE; x++) {
			/* Full convolution index x+2 selects padded input x..x+2. */
			int r = (int)(scratch->horizontal[0][x + 2] + 0.5f);
			int g = (int)(scratch->horizontal[1][x + 2] + 0.5f);
			int b = (int)(scratch->horizontal[2][x + 2] + 0.5f);
			unsigned pixel = ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
			int offset = (y * SIDE + x) * 2;
			dst[offset] = pixel >> 8;
			dst[offset + 1] = pixel;
		}
		if (times) {
			uint64_t t3 = mandrillMicroseconds();
			times[0] += t1 - t0;
			times[1] += t2 - t1;
			times[2] += t3 - t2;
		}
	}
cleanup:
	free(scratch);
	if (times) times[3] = mandrillMicroseconds() - start;
	return status;
}

/* Non-separable kernels are expressed using row convolutions plus exact
 * integer-valued corrections. Do not round/clamp intermediate results.
 */
static int32_t rowFilter(const uint8_t *src, uint8_t *dst, int mode, double *times)
{
	if (mode < 3 || mode > 5) return -1;
	typedef struct {
		RowCache cache;
		float input[2][3][SIDE + 2];
		float output[2][3][SIDE + 4];
	} Scratch;
	static const float sharpen[3] = {-1, 5, -1};
	static const float box[3] = {1, 1, 1};
	/* Convolution reverses the taps: this computes right - left. */
	static const float gradient[3] = {1, 0, -1};
	const float *kernel = mode == 3 ? sharpen : mode == 4 ? box : gradient;
	uint64_t start = times ? mandrillMicroseconds() : 0;
	Scratch *scratch = malloc(sizeof(Scratch));
	if (!scratch) return -2;
	if (times) times[0] = times[1] = times[2] = 0;
	int status = 0;
	for (int y = 0; y < SIDE; y++) {
		uint64_t t0 = times ? mandrillMicroseconds() : 0;
		if (y == 0) initializeRows(src, &scratch->cache);
		else advanceRows(src, &scratch->cache, y - 1);
		const DecodedRow *top = &scratch->cache.rows[y % 3];
		const DecodedRow *middle = &scratch->cache.rows[(y + 1) % 3];
		const DecodedRow *bottom = &scratch->cache.rows[(y + 2) % 3];
		for (int c = 0; c < 3; c++) {
			if (mode == 3) memcpy(scratch->input[0][c], middle->channels[c], sizeof(middle->channels[c]));
			else {
				for (int x = 0; x < SIDE + 2; x++) {
					scratch->input[0][c][x] = top->channels[c][x] + middle->channels[c][x] + bottom->channels[c][x];
					if (mode == 5) scratch->input[1][c][x] = bottom->channels[c][x] - top->channels[c][x];
				}
			}
		}
		uint64_t t1 = times ? mandrillMicroseconds() : 0;
		for (int c = 0; c < 3; c++) {
			status = mandrillConvolveRow(scratch->input[0][c], SIDE + 2, kernel, scratch->output[0][c]);
			if (status) goto cleanup;
			if (mode == 5) {
				status = mandrillConvolveRow(scratch->input[1][c], SIDE + 2, box, scratch->output[1][c]);
				if (status) goto cleanup;
			}
		}
		uint64_t t2 = times ? mandrillMicroseconds() : 0;
		for (int x = 0; x < SIDE; x++) {
			int rgb[3];
			for (int c = 0; c < 3; c++) {
				/* These three kernels produce exact integer-valued floats.
				 * Convert before correction, then clamp without float rounding.
				 * Intermediates are bounded by a few thousand, safely in int.
				 */
				int value = (int)scratch->output[0][c][x + 2];
				if (mode == 3) value -= (int)top->channels[c][x + 1] + (int)bottom->channels[c][x + 1];
				else if (mode == 4) {
					value = 9 * (int)middle->channels[c][x + 1] - value;
					if (value < 0) value = -value;
				}
				else value += (int)scratch->output[1][c][x + 2] + (int)middle->channels[c][x + 1] + 128;
				rgb[c] = value < 0 ? 0 : value > 255 ? 255 : value;
			}
			unsigned pixel = ((rgb[0] >> 3) << 11) | ((rgb[1] >> 2) << 5) | (rgb[2] >> 3);
			int offset = (y * SIDE + x) * 2;
			dst[offset] = pixel >> 8;
			dst[offset + 1] = pixel;
		}
		if (times) {
			uint64_t t3 = mandrillMicroseconds();
			times[0] += t1 - t0;
			times[1] += t2 - t1;
			times[2] += t3 - t2;
		}
	}
cleanup:
	free(scratch);
	if (times) times[3] = mandrillMicroseconds() - start;
	return status;
}

int32_t mandrillFilter(const uint8_t *src, uint8_t *dst, int32_t mode)
{
	if (mode < 0 || mode > 12) return -1;
	if (mode >= 6) return mandrillExtraFilter(src, dst, mode);
	if (mode == 2) return gaussianFilter(src, dst, NULL);
	if (mode >= 3) return rowFilter(src, dst, mode, NULL);
	if (mode == 0) {
		memcpy(dst, src, SIDE * SIDE * 2);
		return 0;
	}
	for (int i = 0; i < SIDE * SIDE * 2; i += 2) {
		unsigned pixel = ((unsigned)src[i] << 8) | src[i + 1];
		int r = pixel >> 11, g = (pixel >> 5) & 63, b = pixel & 31;
		r = (r << 3) | (r >> 2);
		g = (g << 2) | (g >> 4);
		b = (b << 3) | (b >> 2);
		int gray = (77 * r + 150 * g + 29 * b + 128) >> 8;
		pixel = ((gray >> 3) << 11) | ((gray >> 2) << 5) | (gray >> 3);
		dst[i] = pixel >> 8;
		dst[i + 1] = pixel;
	}
	return 0;
}

/* Same row algorithm with per-row timing, never per-pixel clock reads. */
static int32_t profileFilter(const uint8_t *src, uint8_t *dst, int mode, double *times)
{
	if (mode < 2 || mode > 5) return -1;
	return mode == 2 ? gaussianFilter(src, dst, times) : rowFilter(src, dst, mode, times);
}

void xs_mandrill_profile(xsMachine *the)
{
	void *source, *destination, *measurements;
	xsUnsignedValue sourceSize, destinationSize, measurementSize;
	int mode = xsmcToInteger(xsArg(2));
	xsmcGetBufferReadable(xsArg(0), &source, &sourceSize);
	xsmcGetBufferWritable(xsArg(1), &destination, &destinationSize);
	xsmcGetBufferWritable(xsArg(3), &measurements, &measurementSize);
	if (sourceSize != SIDE * SIDE * 2 || destinationSize != SIDE * SIDE * 2 || measurementSize != 4 * sizeof(double))
		xsRangeError("invalid profile buffer");
	int status = profileFilter(source, destination, mode, measurements);
	xsmcSetInteger(xsResult, status);
}

void xs_mandrill_filter(xsMachine *the)
{
	void *source;
	void *destination;
	xsUnsignedValue sourceSize, destinationSize;
	int mode = xsmcToInteger(xsArg(2));
	xsmcGetBufferReadable(xsArg(0), &source, &sourceSize);
	xsmcGetBufferWritable(xsArg(1), &destination, &destinationSize);
	if (sourceSize != SIDE * SIDE * 2 || destinationSize != SIDE * SIDE * 2)
		xsRangeError("invalid image buffer");
	int status = mandrillFilter(source, destination, mode);
	xsmcSetInteger(xsResult, status);
}
