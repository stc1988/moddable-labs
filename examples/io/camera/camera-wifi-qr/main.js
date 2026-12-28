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

import {} from "piu/MC";
import Camera from "embedded:io/image/in/camera";
import WiFi from "embedded:network/interface/wifi";
import keyValue from "embedded:storage/key-value";
import TextDecoder from "text/decoder";
import Timer from "timer";
import Decoder from "decoder";
import parseWiFi from "wifiQR";

const width = 320, height = 240;
const bar = new Skin({ fill: "#102338" });
const actionBar = new Skin({ fill: ["#102338", "#00796B"] });
const style = new Style({ font: "600 28px Open Sans", color: "white" });

class Provisioning extends Behavior {
	onCreate(application, model) {
		this.model = model;
		this.touches = 0;
		this.settings = keyValue.open({ path: "camera-wifi-qr", format: "string" });
		const saved = this.settings.read("network");
		if (saved)
			this.connect(JSON.parse(saved), false);
		else
			this.scan();
	}
	scan() {
		this.state = "scan";
		this.model.INPUT.string = "";
		this.network = undefined;
		this.model.STATUS.string = "Scan Wi-Fi QR";
		this.model.ACTION.string = "";
		if (!this.decoder) {
			this.decoder = new Decoder();
			this.text = new TextDecoder();
			this.frame = new SharedArrayBuffer(width * height * 2);
		}
		this.camera = new Camera({
			width, height, imageType: screen.pixelFormat, format: "buffer",
			onReadable: () => this.readFrame()
		});
		this.model.PREVIEW.visible = true;
		this.nextScan = Date.now() + 300;
		this.camera.start();
	}
	readFrame() {
		if ((this.state !== "scan") || (this.camera.read(this.frame) !== this.frame.byteLength))
			return;
		this.model.PREVIEW.buffer = this.frame;
		const now = Date.now();
		if (now < this.nextScan)
			return;
		this.nextScan = now + 300;
		const payload = this.decoder.read(this.frame);
		if (!payload)
			return;
		const network = parseWiFi(this.text.decode(payload));
		if (!network) {
			this.model.STATUS.string = "Unsupported Wi-Fi";
			return;
		}
		// Leave onReadable before shutting down the camera.
		this.state = "closing";
		this.model.PREVIEW.visible = false;
		this.timeout = Timer.set(() => {
			this.timeout = undefined;
			this.camera.close();
			this.camera = undefined;
			this.network = network;
			this.state = "confirm";
			this.model.INPUT.string = `Touch ${this.touches}`;
			this.model.STATUS.string = network.SSID;
			this.model.ACTION.string = "Cancel     |     Connect";
		}, 0);
	}
	connect(network, save) {
		this.state = "connecting";
		this.model.STATUS.string = "Connecting...";
		this.model.ACTION.string = "Tap to cancel";
		this.wifi ??= new WiFi({ onChanged: () => this.onWiFiChanged() });
		this.network = network;
		this.save = save;
		this.timeout = Timer.set(() => this.failed(), 20000);
		try {
			this.wifi.connect(network);
		}
		catch {
			this.failed();
		}
	}
	onWiFiChanged() {
		const connection = this.wifi.connection;
		if (connection >= 500 && this.state === "connecting") {
			Timer.clear(this.timeout);
			this.timeout = undefined;
			this.state = "online";
			this.model.STATUS.string = "Connected";
			this.model.ACTION.string = "Tap to scan again";
			if (this.save) {
				try {
					this.settings.write("network", JSON.stringify(this.network));
				}
				catch {
					this.model.STATUS.string = "Wi-Fi OK, not saved";
				}
			}
			this.network = undefined;
		}
		else if (connection <= 200 && (this.state === "connecting" || this.state === "online"))
			this.failed();
	}
	failed() {
		this.state = "failed";
		Timer.clear(this.timeout);
		this.timeout = undefined;
		this.wifi.disconnect();
		this.network = undefined;
		this.model.STATUS.string = "Wi-Fi unavailable";
		this.model.ACTION.string = "Tap to scan again";
	}
	actionAt(x, y) {
		if (x < 0 || x >= width || y < 0 || y >= height)
			return;
		if (this.state === "confirm") {
			if (y >= this.model.ACTION.y)
				return x < width / 2 ? "cancel" : "connect";
		}
		else if (this.state !== "scan" && this.state !== "closing")
			return this.state;
	}
	onTouchBegan(application, id, x, y, ticks) {
		this.onTouchCancelled();
		this.action = this.actionAt(x, y);
		if (!this.action)
			return;
		this.pressX = x;
		this.pressY = y;
		this.pressStart = this.lastSample = ticks;
		this.model.INPUT.string = `Touch ${++this.touches}  (${x}, ${y})`;
	}
	onTouchMoved(application, id, x, y, ticks) {
		if (!this.action)
			return;
		if (!this.samePress(x, y, ticks))
			return this.onTouchCancelled();
		this.lastSample = ticks;
		// Piu reports repeated samples even when the finger stays still.
		if (ticks - this.pressStart >= 100)
			this.model.ACTION.state = 1;
	}
	samePress(x, y, ticks) {
		return this.action === this.actionAt(x, y) && ticks - this.lastSample < 100 &&
			Math.abs(x - this.pressX) <= 16 && Math.abs(y - this.pressY) <= 16;
	}
	onTouchCancelled() {
		this.action = undefined;
		this.model.ACTION.state = 0;
	}
	onTouchEnded(application, id, x, y, ticks) {
		const action = this.action;
		const accepted = action && this.model.ACTION.state && this.samePress(x, y, ticks);
		this.onTouchCancelled();
		if (!accepted)
			return;
		if (action === "connect")
			return this.connect(this.network, true);
		if (action !== "cancel") {
			Timer.clear(this.timeout);
			this.timeout = undefined;
			this.wifi.disconnect();
		}
		this.scan();
	}
	onQuit() {
		Timer.clear(this.timeout);
		this.camera?.close();
		this.wifi?.close();
		this.settings.close();
	}
}

const App = Application.template($ => ({
	active: true, Behavior: Provisioning, skin: bar, style,
	contents: [
		ImageBuffer($, { anchor: "PREVIEW", imageWidth: width, imageHeight: height, visible: false }),
		Label($, { anchor: "STATUS", left: 0, right: 0, top: 0, height: 44, skin: bar }),
		Label($, { anchor: "INPUT", left: 0, right: 0, height: 44 }),
		Label($, { anchor: "ACTION", left: 0, right: 0, bottom: 0, height: 48, skin: actionBar })
	],
	pixels: width * 16, commandListLength: 4096, displayListLength: 4096, touchCount: 1
}));

export default new App({});
