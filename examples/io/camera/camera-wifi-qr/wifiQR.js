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

// Wi-Fi QR fields may appear in any order and contain escaped delimiters.
export default function parseWiFi(text) {
	if (!text.startsWith("WIFI:") || /[\0\r\n\uFFFD]/.test(text))
		return;

	const fields = Object.create(null);
	let field = "";
	for (let i = 5; i < text.length; i++) {
		const c = text[i];
		if (c === "\\") {
			if (++i === text.length)
				return;
			field += text[i];
		}
		else if (c === ";") {
			if (!field)
				continue;
			const colon = field.indexOf(":");
			if (colon < 1)
				return;
			const key = field.slice(0, colon);
			if (key in fields)
				return;
			fields[key] = field.slice(colon + 1);
			field = "";
		}
		else
			field += c;
	}
	const { S: SSID, T: type, P: password } = fields;
	if (field || !SSID || ArrayBuffer.fromString(SSID).byteLength > 32)
		return;
	if ((!type || type === "nopass") && !password)
		return { SSID };
	if ((type !== "WPA" && type !== "WPA2") || !password)
		return;
	const length = ArrayBuffer.fromString(password).byteLength;
	if ((length >= 8 && length <= 63) || /^[0-9a-fA-F]{64}$/.test(password))
		return { SSID, password };
}
