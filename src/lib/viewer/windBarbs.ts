/**
 * WMO wind-barb geometry and canvas drawing. Pure (no Svelte/OpenLayers) so the VAD profile panel
 * and the PPI map overlay share one drawing routine and the speed -> glyph rules are unit-testable.
 *
 * Convention: speeds in knots, rounded to the nearest 5 kt. Pennant (flag) = 50 kt, full barb =
 * 10 kt, half barb = 5 kt, circle = calm (< 2.5 kt). The staff points toward the direction the wind
 * blows FROM (meteorological direction, degrees clockwise from north); the feathers hang on the
 * staff's far end, to its right.
 */

const DEG = Math.PI / 180;

export interface BarbSpec {
	calm: boolean;
	flags: number;
	full: number;
	half: number;
}

export function barbSpec(speedKts: number): BarbSpec {
	if (!Number.isFinite(speedKts) || speedKts < 2.5) {
		return { calm: true, flags: 0, full: 0, half: 0 };
	}
	let rem = Math.round(speedKts / 5) * 5;
	const flags = Math.floor(rem / 50);
	rem %= 50;
	const full = Math.floor(rem / 10);
	rem %= 10;
	const half = Math.floor(rem / 5);
	return { calm: false, flags, full, half };
}

export interface BarbGeometry {
	spec: BarbSpec;
	/** Calm circle radius (only meaningful when `spec.calm`). */
	calmRadius: number;
	/** Staff + feather segments as [x1, y1, x2, y2], origin at the station, staff along -y. */
	lines: [number, number, number, number][];
	/** Pennants as [x1, y1, x2, y2, x3, y3]. */
	flags: [number, number, number, number, number, number][];
}

export const BARB_STAFF_LEN = 30;

/** Barb glyph for a speed, drawn with the staff pointing up (north), station at (0, 0). */
export function barbGeometry(speedKts: number, scale = 1): BarbGeometry {
	const spec = barbSpec(speedKts);
	const geo: BarbGeometry = { spec, calmRadius: 4 * scale, lines: [], flags: [] };
	if (spec.calm) return geo;

	const staffLen = BARB_STAFF_LEN * scale;
	const barbLen = 9 * scale;
	const gap = 4 * scale;
	geo.lines.push([0, 0, 0, -staffLen]);

	let pos = -staffLen;
	for (let i = 0; i < spec.flags; i++) {
		geo.flags.push([0, pos, barbLen, pos + 2 * scale, 0, pos + 6 * scale]);
		pos += 7 * scale;
	}
	for (let i = 0; i < spec.full; i++) {
		geo.lines.push([0, pos, barbLen, pos - 3 * scale]);
		pos += gap;
	}
	for (let i = 0; i < spec.half; i++) {
		// A lone half barb sits one gap in from the tip so it is not mistaken for a full one.
		if (pos === -staffLen) pos += gap;
		geo.lines.push([0, pos, barbLen * 0.5, pos - 1.5 * scale]);
		pos += gap;
	}
	return geo;
}

export interface DrawBarbOptions {
	scale?: number;
	color?: string;
	lineWidth?: number;
	/** Contrast outline drawn under the glyph so it reads on any background. */
	haloColor?: string;
}

/** Draw a barb centred on (x, y), rotated to `dirDeg`. */
export function drawBarb(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	speedKts: number,
	dirDeg: number,
	opts: DrawBarbOptions = {}
): void {
	const scale = opts.scale ?? 1;
	const color = opts.color ?? 'rgba(255,255,255,0.9)';
	const lw = (opts.lineWidth ?? 1.5) * scale;
	const geo = barbGeometry(speedKts, scale);

	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(dirDeg * DEG);
	ctx.lineJoin = 'round';
	ctx.lineCap = 'round';

	const paint = (stroke: string, width: number, fillFlags: boolean) => {
		ctx.strokeStyle = stroke;
		ctx.fillStyle = stroke;
		ctx.lineWidth = width;
		if (geo.spec.calm) {
			ctx.beginPath();
			ctx.arc(0, 0, geo.calmRadius, 0, Math.PI * 2);
			ctx.stroke();
			return;
		}
		for (const [x1, y1, x2, y2] of geo.lines) {
			ctx.beginPath();
			ctx.moveTo(x1, y1);
			ctx.lineTo(x2, y2);
			ctx.stroke();
		}
		for (const [x1, y1, x2, y2, x3, y3] of geo.flags) {
			ctx.beginPath();
			ctx.moveTo(x1, y1);
			ctx.lineTo(x2, y2);
			ctx.lineTo(x3, y3);
			ctx.closePath();
			if (fillFlags) ctx.fill();
			ctx.stroke();
		}
	};

	if (opts.haloColor) paint(opts.haloColor, lw + 2 * scale, false);
	paint(color, lw, true);
	ctx.restore();
}
