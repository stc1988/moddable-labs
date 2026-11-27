#include "extras.h"
#include "filters-platform.h"
#include <stdlib.h>
#include <string.h>

#define SIDE 192

static void readRGB(const uint8_t *source, int x, int y, int rgb[3])
{
	int offset = (y * SIDE + x) * 2;
	unsigned pixel = ((unsigned)source[offset] << 8) | source[offset + 1];
	int r = pixel >> 11, g = (pixel >> 5) & 63, b = pixel & 31;
	rgb[0] = (r << 3) | (r >> 2);
	rgb[1] = (g << 2) | (g >> 4);
	rgb[2] = (b << 3) | (b >> 2);
}

static int gray(const int rgb[3])
{
	return (77 * rgb[0] + 150 * rgb[1] + 29 * rgb[2] + 128) >> 8;
}

static void writeRGB(uint8_t *destination, int x, int y, const int rgb[3])
{
	unsigned pixel = ((rgb[0] >> 3) << 11) | ((rgb[1] >> 2) << 5) | (rgb[2] >> 3);
	int offset = (y * SIDE + x) * 2;
	destination[offset] = pixel >> 8;
	destination[offset + 1] = pixel;
}

static int clamp(int value)
{
	return value < 0 ? 0 : value > 255 ? 255 : value;
}

static void pointFilter(const uint8_t *source, uint8_t *destination, int mode)
{
	for (int y = 0; y < SIDE; y++) {
		for (int x = 0; x < SIDE; x++) {
			int rgb[3], output[3];
			readRGB(source, x, y, rgb);
			if (mode == 6) {
				output[0] = clamp((393 * rgb[0] + 769 * rgb[1] + 189 * rgb[2] + 500) / 1000);
				output[1] = clamp((349 * rgb[0] + 686 * rgb[1] + 168 * rgb[2] + 500) / 1000);
				output[2] = clamp((272 * rgb[0] + 534 * rgb[1] + 131 * rgb[2] + 500) / 1000);
			}
			else if (mode == 7) {
				for (int c = 0; c < 3; c++) output[c] = 255 - rgb[c];
			}
			else if (mode == 8) output[0] = output[1] = output[2] = gray(rgb) >= 128 ? 255 : 0;
			else {
				for (int c = 0; c < 3; c++) output[c] = (rgb[c] >> 6) * 85;
			}
			writeRGB(destination, x, y, output);
		}
	}
}

typedef struct {
	float values[SIDE + 2];
} GrayRow;

static void decodeGray(const uint8_t *source, int y, GrayRow *row)
{
	for (int x = 0; x < SIDE; x++) {
		int rgb[3];
		readRGB(source, x, y, rgb);
		row->values[x + 1] = gray(rgb);
	}
	row->values[0] = row->values[1];
	row->values[SIDE + 1] = row->values[SIDE];
}

/* Sobel on luminance, using two separable row convolutions.
 * Gx = H[right-left](T+2M+B), Gy = H[1,2,1](B-T).
 * Display the L1 magnitude / 4, clamped to 255.
 */
static int32_t sobel(const uint8_t *source, uint8_t *destination)
{
	typedef struct {
		GrayRow rows[3];
		float input[2][SIDE + 2];
		float output[2][SIDE + 4];
	} Scratch;
	static const float derivative[3] = {1, 0, -1};
	static const float smooth[3] = {1, 2, 1};
	Scratch *scratch = malloc(sizeof(Scratch));
	if (!scratch) return -2;
	decodeGray(source, 0, &scratch->rows[0]);
	scratch->rows[1] = scratch->rows[0];
	decodeGray(source, 1, &scratch->rows[2]);
	int status = 0;
	for (int y = 0; y < SIDE; y++) {
		if (y > 0) {
			GrayRow *next = &scratch->rows[(y - 1) % 3];
			if (y + 1 < SIDE) decodeGray(source, y + 1, next);
			else *next = scratch->rows[(y + 1) % 3];
		}
		const GrayRow *top = &scratch->rows[y % 3];
		const GrayRow *middle = &scratch->rows[(y + 1) % 3];
		const GrayRow *bottom = &scratch->rows[(y + 2) % 3];
		for (int x = 0; x < SIDE + 2; x++) {
			scratch->input[0][x] = top->values[x] + 2 * middle->values[x] + bottom->values[x];
			scratch->input[1][x] = bottom->values[x] - top->values[x];
		}
		status = mandrillConvolveRow(scratch->input[0], SIDE + 2, derivative, scratch->output[0]);
		if (status) break;
		status = mandrillConvolveRow(scratch->input[1], SIDE + 2, smooth, scratch->output[1]);
		if (status) break;
		for (int x = 0; x < SIDE; x++) {
			int gx = (int)scratch->output[0][x + 2], gy = (int)scratch->output[1][x + 2];
			int magnitude = clamp((abs(gx) + abs(gy) + 2) / 4);
			int rgb[3] = {magnitude, magnitude, magnitude};
			writeRGB(destination, x, y, rgb);
		}
	}
	free(scratch);
	return status;
}

typedef struct {
	uint8_t channels[3][SIDE + 2];
} ColorRow;

static void decodeColor(const uint8_t *source, int y, ColorRow *row)
{
	for (int x = 0; x < SIDE; x++) {
		int rgb[3];
		readRGB(source, x, y, rgb);
		for (int c = 0; c < 3; c++) row->channels[c][x + 1] = rgb[c];
	}
	for (int c = 0; c < 3; c++) {
		row->channels[c][0] = row->channels[c][1];
		row->channels[c][SIDE + 1] = row->channels[c][SIDE];
	}
}

static int32_t median(const uint8_t *source, uint8_t *destination)
{
	ColorRow *rows = malloc(3 * sizeof(ColorRow));
	if (!rows) return -2;
	decodeColor(source, 0, &rows[0]);
	rows[1] = rows[0];
	decodeColor(source, 1, &rows[2]);
	for (int y = 0; y < SIDE; y++) {
		if (y > 0) {
			ColorRow *next = &rows[(y - 1) % 3];
			if (y + 1 < SIDE) decodeColor(source, y + 1, next);
			else *next = rows[(y + 1) % 3];
		}
		for (int x = 0; x < SIDE; x++) {
			int rgb[3];
			for (int c = 0; c < 3; c++) {
				uint8_t values[9];
				for (int dy = 0; dy < 3; dy++) {
					memcpy(values + dy * 3, &rows[(y + dy) % 3].channels[c][x], 3);
				}
				for (int i = 1; i < 9; i++) {
					uint8_t value = values[i];
					int j = i;
					while (j > 0 && values[j - 1] > value) {
						values[j] = values[j - 1];
						j--;
					}
					values[j] = value;
				}
				rgb[c] = values[4];
			}
			writeRGB(destination, x, y, rgb);
		}
	}
	free(rows);
	return 0;
}

static void mosaic(const uint8_t *source, uint8_t *destination)
{
	const int block = 12;
	for (int y = 0; y < SIDE; y += block) {
		for (int x = 0; x < SIDE; x += block) {
			int right = x + block < SIDE ? x + block : SIDE;
			int bottom = y + block < SIDE ? y + block : SIDE;
			int sum[3] = {0, 0, 0};
			for (int py = y; py < bottom; py++) {
				for (int px = x; px < right; px++) {
					int rgb[3];
					readRGB(source, px, py, rgb);
					for (int c = 0; c < 3; c++) sum[c] += rgb[c];
				}
			}
			int count = (right - x) * (bottom - y);
			for (int c = 0; c < 3; c++) sum[c] = (sum[c] + count / 2) / count;
			for (int py = y; py < bottom; py++) {
				for (int px = x; px < right; px++) writeRGB(destination, px, py, sum);
			}
		}
	}
}

int32_t mandrillExtraFilter(const uint8_t *source, uint8_t *destination, int mode)
{
	if (mode >= 6 && mode <= 9) pointFilter(source, destination, mode);
	else if (mode == 10) return sobel(source, destination);
	else if (mode == 11) return median(source, destination);
	else if (mode == 12) mosaic(source, destination);
	else return -1;
	return 0;
}
