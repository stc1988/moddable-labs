/*
 * Copyright (c) 2024-2026 Moddable Tech, Inc.
 *
 *   This file is part of the Moddable SDK.
 *
 *   This work is licensed under the
 *       Creative Commons Attribution 4.0 International License.
 *   To view a copy of this license, visit
 *       <http://creativecommons.org/licenses/by/4.0>
 *   or send a letter to Creative Commons, PO Box 1866,
 *   Mountain View, CA 94042, USA.
 *
 */

#include "xsmc.h"
#include "quirc.h"
#include <string.h>

enum { width = 320, height = 240 };

void xs_qr_destructor(void *data)
{
	if (data)
		quirc_destroy(data);
}

void xs_qr_constructor(xsMachine *the)
{
	struct quirc *qr = quirc_new();
	if (!qr || quirc_resize(qr, width, height)) {
		xs_qr_destructor(qr);
		xsUnknownError("cannot allocate QR decoder");
	}
	xsmcSetHostData(xsThis, qr);
}

void xs_qr_read(xsMachine *the)
{
	struct quirc *qr = xsmcGetHostDataValidate(xsThis, xs_qr_destructor);
	uint8_t *src;
	xsUnsignedValue size;
	xsmcGetBufferReadable(xsArg(0), (void **)&src, &size);
	if (size != width * height * 2)
		xsRangeError("expected QVGA RGB565BE");

	// Convert the CoreS3 preview directly into quirc's grayscale buffer.
	uint8_t *dst = quirc_begin(qr, NULL, NULL);
	for (int i = 0; i < width * height; i++, src += 2) {
		int pixel = (src[0] << 8) | src[1];
		int red = pixel >> 11;
		int green = (pixel >> 5) & 63;
		int blue = pixel & 31;
		dst[i] = (red * 77 + green * 75 + blue * 29) >> 5;
	}
	quirc_end(qr);

	for (int i = 0; i < quirc_count(qr); i++) {
		struct quirc_code code;
		struct quirc_data data;
		quirc_extract(qr, i, &code);
		quirc_decode_error_t error = quirc_decode(&code, &data);
		if (error == QUIRC_ERROR_DATA_ECC) {
			quirc_flip(&code);
			error = quirc_decode(&code, &data);
		}
		if (!error && data.payload_len >= 5 && !memcmp(data.payload, "WIFI:", 5)) {
			xsmcSetArrayBuffer(xsResult, data.payload, data.payload_len);
			return;
		}
	}
}
