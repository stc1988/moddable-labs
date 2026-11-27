import {} from "piu/MC";
import Bitmap from "commodetto/Bitmap";
import Resource from "Resource";
import applyFilter, { profileFilter } from "filter";
import Time from "time";
import config from "mc/config";

const filters = [
	"Original", "Grayscale", "Gaussian blur", "Sharpen", "Edge detect", "Emboss",
	"Sepia", "Negative", "Threshold", "Posterize", "Sobel", "Median", "Mosaic",
];
const autoSwitches = filters.length * 3;
const recoveryTick = 10 + autoSwitches;
const text = new Style({ font: "OpenSans-Regular-16", color: "#edf2f7", horizontal: "center" });
const muted = new Style({ font: "OpenSans-Regular-16", color: "#9fadc0", horizontal: "center" });

class ImageBehavior extends Behavior {
	onCreate(port, data) { this.data = data; }
	onDraw(port) { port.drawTexture(this.data.texture, "white", 0, 0, 0, 0, 192, 192); }
}

class AppBehavior extends Behavior {
	onCreate(application, data) {
		this.data = data;
		this.index = 0;
		this.source = new Resource("mandrill.rgb565");
		if (config.mandrillProfile) this.measurements = new Float64Array(4);
		// A stable address is required because Texture retains the pixel pointer.
		this.pixels = new SharedArrayBuffer(192 * 192 * 2);
		this.bitmap = new Bitmap(192, 192, Bitmap.RGB565BE, this.pixels, 0);
		data.texture = new Texture(null, null, this.bitmap);
	}
	onDisplaying(application) {
		this.render(application);
		if (config.mandrillAutoTest) {
			this.testing = true;
			this.testTick = 0;
			trace(`MANDRILL: settling 5s, baseline 5s, switches ${autoSwitches}s, recovery 5s\n`);
			application.interval = 1000;
			application.start();
		}
	}
	onTouchBegan(application, id, x, y, ticks) { application.captureTouch(id, x, y, ticks); }
	onTouchEnded(application) {
		if (!this.testing) application.defer("onNext");
	}
	onNext(application) {
		this.index = (this.index + 1) % filters.length;
		this.render(application);
	}
	onTimeChanged(application) {
		const tick = ++this.testTick;
		if (tick === 5) trace("MANDRILL: baseline\n");
		if (tick >= 10 && tick < recoveryTick) this.onNext(application);
		if (tick === recoveryTick) trace("MANDRILL: recovery\n");
		if (tick === recoveryTick + 5) {
			application.stop();
			this.testing = false;
			this.data.FOOTER.string = "Auto complete";
			trace(`MANDRILL: ${autoSwitches} switches passed\n`);
		}
	}
	render(application) {
		const start = Time.ticks;
		const status = applyFilter(this.source, this.pixels, this.index);
		if (status) throw new Error(`Filter failed: ${status}`);
		const elapsed = Time.delta(start);
		this.data.TITLE.string = `${this.index + 1}/${filters.length}  ${filters[this.index]}`;
		this.data.STATUS.string = `${elapsed} ms  /  192 x 192`;
		this.data.IMAGE.invalidate();
		trace(`MANDRILL: ${filters[this.index]} ${elapsed} ms\n`);
		if (this.measurements && this.index >= 2 && this.index <= 5) {
			const status = profileFilter(this.source, this.pixels, this.index, this.measurements.buffer);
			if (status) throw new Error(`Profile failed: ${status}`);
			const [prepare, dsp, pack, total] = this.measurements;
			const grouping = "192-pixel rows";
			trace(`MANDRILL PROFILE: ${filters[this.index]} prepare=${prepare} us dsp=${dsp} us pack=${pack} us total=${total} us (${grouping})\n`);
		}
	}
}

const MandrillApp = Application.template($ => ({
	active: true, skin: new Skin({ fill: "#101823" }), Behavior: AppBehavior,
	contents: [
		Label($, { anchor: "TITLE", top: 6, left: 0, right: 0, height: 26, style: text }),
		Port($, { anchor: "IMAGE", width: 192, height: 192, Behavior: ImageBehavior }),
		Label($, { anchor: "STATUS", bottom: 27, left: 0, right: 0, height: 20, style: muted }),
		Label($, { anchor: "FOOTER", bottom: 5, left: 0, right: 0, height: 20,
			string: config.mandrillAutoTest ? "Auto: 1s / 3 cycles" : "Tap anywhere for next filter", style: muted }),
	],
}));

export default function() {
	return new MandrillApp({}, { displayListLength: 4096, commandListLength: 4096, touchCount: 1 });
}
