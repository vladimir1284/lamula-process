// Key layout of the public `unidata-nexrad-level3` bucket (verified 2026-11-29):
//   {SITE3}_{PROD}_{YYYY}_{MM}_{DD}_{HH}_{MM}_{SS}   e.g. BYX_NST_2026_07_26_11_39_48
// The time in the key is the volume start, so it equals the Level II volume start. Objects exist
// from at least 2020-03-31 (earlier prefixes return nothing); responses carry
// `Access-Control-Allow-Origin: *`.

export const L3_BUCKET_URL = 'https://unidata-nexrad-level3.s3.amazonaws.com/';

/** Largest gap between the L2 volume start and an L3 key we still call "the same volume". */
export const MAX_VOLUME_DELTA_MS = 3 * 60_000;

/** Feed id for a NEXRAD site code: 'KBYX' -> 'BYX', 'TJUA' -> 'JUA', 'BYX' stays. */
export function l3SiteId(code: string): string | null {
	const c = code.trim().toUpperCase();
	if (/^[KPT][A-Z0-9]{3}$/.test(c)) return c.slice(1);
	if (/^[A-Z0-9]{3}$/.test(c)) return c;
	return null;
}

const KEY_RE = /^[A-Z0-9]{3}_[A-Z0-9]{3}_(\d{4})_(\d{2})_(\d{2})_(\d{2})_(\d{2})_(\d{2})$/;

export function l3KeyTimeMs(key: string): number | null {
	const m = KEY_RE.exec(key);
	if (!m) return null;
	return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
}

const p2 = (n: number) => String(n).padStart(2, '0');

/** Listing prefixes (one per UTC hour) covering [ms - tol, ms + tol]. */
export function l3Prefixes(site: string, product: string, ms: number, tol: number): string[] {
	const out: string[] = [];
	for (let h = Math.floor((ms - tol) / 3_600_000); h <= Math.floor((ms + tol) / 3_600_000); h++) {
		const d = new Date(h * 3_600_000);
		out.push(
			`${site}_${product}_${d.getUTCFullYear()}_${p2(d.getUTCMonth() + 1)}_${p2(d.getUTCDate())}_${p2(d.getUTCHours())}`
		);
	}
	return out;
}

/** Closest key to `ms` within `tol`, or null. */
export function nearestL3Key(keys: string[], ms: number, tol = MAX_VOLUME_DELTA_MS): string | null {
	let best: string | null = null;
	let bestD = Infinity;
	for (const k of keys) {
		const t = l3KeyTimeMs(k);
		if (t === null) continue;
		const d = Math.abs(t - ms);
		if (d <= tol && d < bestD) {
			best = k;
			bestD = d;
		}
	}
	return best;
}
