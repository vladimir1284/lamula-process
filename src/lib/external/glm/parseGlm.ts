import { openNetcdf4 } from '$lib/parsers/netcdf4';

/** Seconds from the GLM epoch (2000-01-01 12:00:00 UTC) to the Unix epoch, in ms. */
const GLM_EPOCH_MS = Date.UTC(2000, 0, 1, 12, 0, 0);

export interface Flash {
	lat: number;
	lon: number;
	/** UTC epoch ms of the flash's first event. */
	timeMs: number;
	/** Raw quality flag; 0 = good. */
	quality: number;
}

/**
 * Flashes of one GLM L2 LCFA file. Time = `product_time` + `flash_time_offset_of_first_event`
 * (checked against a real file: offsets span ~0-20 s). Fill/NaN rows are dropped; quality is
 * returned, not filtered -- the caller decides.
 */
export async function parseGlmFlashes(bytes: Uint8Array): Promise<Flash[]> {
	const nc = await openNetcdf4(bytes);
	const lat = nc.variable('flash_lat');
	const lon = nc.variable('flash_lon');
	const off = nc.variable('flash_time_offset_of_first_event');
	const q = nc.variable('flash_quality_flag');
	const productTime = nc.scalar('product_time');
	if (!lat || !lon || !off || Number.isNaN(productTime)) {
		throw new Error('Not a GLM L2 LCFA file (missing flash variables)');
	}
	const out: Flash[] = [];
	for (let i = 0; i < lat.values.length; i++) {
		const la = lat.values[i];
		const lo = lon.values[i];
		const o = off.values[i];
		if (!Number.isFinite(la) || !Number.isFinite(lo) || !Number.isFinite(o)) continue;
		out.push({
			lat: la,
			lon: lo,
			timeMs: GLM_EPOCH_MS + (productTime + o) * 1000,
			quality: q ? q.values[i] : 0
		});
	}
	return out;
}

export interface FlashFilter {
	startMs: number;
	endMs: number;
	/** [west, south, east, north] degrees. */
	bbox: [number, number, number, number];
	/** Keep only quality === 0. Default true. */
	goodOnly?: boolean;
}

export function filterFlashes(flashes: Flash[], f: FlashFilter): Flash[] {
	const [w, s, e, n] = f.bbox;
	const goodOnly = f.goodOnly ?? true;
	return flashes.filter(
		(x) =>
			x.timeMs >= f.startMs &&
			x.timeMs <= f.endMs &&
			x.lon >= w &&
			x.lon <= e &&
			x.lat >= s &&
			x.lat <= n &&
			(!goodOnly || x.quality === 0)
	);
}
