/**
 * GOES GLM (Geostationary Lightning Mapper) L2 file addressing on the public AWS Open Data
 * buckets. Pure functions: which satellite/bucket serves a date, which hour prefixes cover a time
 * window, and the start time encoded in an object key. No network here.
 */

export type GoesSatellite = 'G16' | 'G19';

export const GLM_PRODUCT = 'GLM-L2-LCFA';

/** GOES-19 replaced GOES-16 as the operational GOES-East on 2025-04-07 15:00 UTC. */
export const GOES19_OPERATIONAL_UTC_MS = Date.UTC(2025, 3, 7, 15, 0, 0);

export function bucketUrl(sat: GoesSatellite): string {
	return sat === 'G19'
		? 'https://noaa-goes19.s3.amazonaws.com/'
		: 'https://noaa-goes16.s3.amazonaws.com/';
}

/** Satellite that was GOES-East at `timeMs`, and the other one to fall back to. */
export function satellitesForTime(timeMs: number): [GoesSatellite, GoesSatellite] {
	return timeMs >= GOES19_OPERATIONAL_UTC_MS ? ['G19', 'G16'] : ['G16', 'G19'];
}

function pad(n: number, w: number): string {
	return String(n).padStart(w, '0');
}

export function dayOfYear(d: Date): number {
	const start = Date.UTC(d.getUTCFullYear(), 0, 1);
	return Math.floor((d.getTime() - start) / 86_400_000) + 1;
}

/** Hour prefixes `GLM-L2-LCFA/{YYYY}/{DDD}/{HH}/` covering [startMs, endMs] inclusive. */
export function hourPrefixes(startMs: number, endMs: number): string[] {
	const out: string[] = [];
	const first = Math.floor(startMs / 3_600_000) * 3_600_000;
	for (let t = first; t <= endMs; t += 3_600_000) {
		const d = new Date(t);
		out.push(
			`${GLM_PRODUCT}/${d.getUTCFullYear()}/${pad(dayOfYear(d), 3)}/${pad(d.getUTCHours(), 2)}/`
		);
	}
	return out;
}

/** Start time of a GLM object key (`..._sYYYYDDDHHMMSSt_e...`), or null if not parseable. */
export function glmKeyStartMs(key: string): number | null {
	const m = /_s(\d{4})(\d{3})(\d{2})(\d{2})(\d{2})(\d)_e/.exec(key);
	if (!m) return null;
	const [, y, doy, hh, mm, ss, tenth] = m;
	return (
		Date.UTC(Number(y), 0, 1) +
		(Number(doy) - 1) * 86_400_000 +
		Number(hh) * 3_600_000 +
		Number(mm) * 60_000 +
		Number(ss) * 1000 +
		Number(tenth) * 100
	);
}

/** Files are 20 s long; keep those overlapping [startMs, endMs]. */
export const GLM_FILE_SPAN_MS = 20_000;
export function keysInWindow(keys: string[], startMs: number, endMs: number): string[] {
	return keys.filter((k) => {
		const s = glmKeyStartMs(k);
		return s !== null && s + GLM_FILE_SPAN_MS >= startMs && s <= endMs;
	});
}
