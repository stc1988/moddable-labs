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

export default class Decoder extends Native("xs_qr_destructor") {
	constructor() {
		super();
		native("xs_qr_constructor").call(this);
	}
	read(frame) {
		return native("xs_qr_read").call(this, frame);
	}
}
