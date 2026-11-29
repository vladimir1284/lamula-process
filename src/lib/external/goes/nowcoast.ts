// GOES imagery for the scan time via the NOAA nowCOAST WMS `time` dimension (issue #4, route 1).
//
// Measured 2026-11-29: each layer keeps 72 frames at 5 min cadence (~6 h of history), and a
// request with a `time` outside that window returns a blank transparent PNG (not the nearest
// frame), so "no image for this scan" cannot be detected from the tile itself. We therefore read
// the time dimension from GetCapabilities first and only mount the layer when a frame within
// MAX_FRAME_DELTA_MS of the scan exists. The service sends `access-control-allow-origin: *`.

export const NOWCOAST_WMS = 'https://nowcoast.noaa.gov/geoserver/satellite/wms';

export type SatelliteChannel = 'ir' | 'vis';

export const SATELLITE_LAYER: Record<SatelliteChannel, string> = {
	ir: 'goes_longwave_imagery',
	vis: 'goes_visible_imagery'
};

/** Frames farther than this from the scan time are not shown (acceptance criterion: +-10 min). */
export const MAX_FRAME_DELTA_MS = 10 * 60_000;

/** [west, south, east, north] covered by the layers (GetCapabilities, 2026-11-29). */
export const NOWCOAST_BBOX: [number, number, number, number] = [-179.5, 10.9, -50.7, 50.5];

export function insideCoverage(lon: number, lat: number): boolean {
	return (
		lon >= NOWCOAST_BBOX[0] &&
		lon <= NOWCOAST_BBOX[2] &&
		lat >= NOWCOAST_BBOX[1] &&
		lat <= NOWCOAST_BBOX[3]
	);
}

/** Parse the `time` dimension of one layer: comma list of ISO instants and/or
 * `start/end/PTnM` ranges. Returns sorted epoch ms. */
export function parseTimeDimension(xml: string, layer: string): number[] {
	const at = xml.indexOf(`<Name>${layer}</Name>`);
	if (at < 0) return [];
	const rest = xml.slice(at);
	const dim = /<Dimension[^>]*name="time"[^>]*>([\s\S]*?)<\/Dimension>/.exec(rest);
	if (!dim) return [];
	const out: number[] = [];
	for (const raw of dim[1].split(',')) {
		const item = raw.trim();
		if (!item) continue;
		if (item.includes('/')) {
			const [a, b, p] = item.split('/');
			const start = Date.parse(a);
			const end = Date.parse(b);
			const m = /^PT(\d+)M$/.exec(p ?? '');
			const step = m ? Number(m[1]) * 60_000 : 0;
			if (Number.isNaN(start) || Number.isNaN(end) || step <= 0) continue;
			for (let t = start; t <= end; t += step) out.push(t);
		} else {
			const t = Date.parse(item);
			if (!Number.isNaN(t)) out.push(t);
		}
	}
	return out.sort((x, y) => x - y);
}

/** Closest frame to `targetMs`, or null when none is within `maxDeltaMs`. */
export function nearestFrame(
	times: number[],
	targetMs: number,
	maxDeltaMs = MAX_FRAME_DELTA_MS
): number | null {
	let best: number | null = null;
	for (const t of times) {
		if (best === null || Math.abs(t - targetMs) < Math.abs(best - targetMs)) best = t;
	}
	return best !== null && Math.abs(best - targetMs) <= maxDeltaMs ? best : null;
}

export type SatelliteResult =
	| { kind: 'ok'; layer: string; timeIso: string; deltaMs: number }
	| { kind: 'none'; reason: 'no-frame' | 'unavailable' };

// GetCapabilities is ~40 KB and the frame list changes every 5 min: cache it briefly.
const CAPS_TTL_MS = 5 * 60_000;
let capsCache: { at: number; xml: string } | null = null;
export function clearSatelliteCache(): void {
	capsCache = null;
}

async function capabilities(signal?: AbortSignal): Promise<string> {
	if (capsCache && Date.now() - capsCache.at < CAPS_TTL_MS) return capsCache.xml;
	const res = await fetch(`${NOWCOAST_WMS}?service=WMS&request=GetCapabilities`, { signal });
	if (!res.ok) throw new Error(`nowCOAST ${res.status}`);
	const xml = await res.text();
	capsCache = { at: Date.now(), xml };
	return xml;
}

/** Find the frame for a scan. Never throws except on abort: any other failure is
 * `{kind:'none', reason:'unavailable'}` (no network, CORS, malformed capabilities). */
export async function findSatelliteFrame(
	channel: SatelliteChannel,
	scanMs: number,
	signal?: AbortSignal
): Promise<SatelliteResult> {
	const layer = SATELLITE_LAYER[channel];
	try {
		const times = parseTimeDimension(await capabilities(signal), layer);
		if (times.length === 0) return { kind: 'none', reason: 'unavailable' };
		const t = nearestFrame(times, scanMs);
		if (t === null) return { kind: 'none', reason: 'no-frame' };
		return { kind: 'ok', layer, timeIso: new Date(t).toISOString(), deltaMs: t - scanMs };
	} catch (e) {
		if (signal?.aborted) throw e;
		return { kind: 'none', reason: 'unavailable' };
	}
}
