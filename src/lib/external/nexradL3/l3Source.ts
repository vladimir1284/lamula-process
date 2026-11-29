import { fetchS3ObjectBytes, listS3Objects } from '$lib/aws-explorer/s3ListObjects';
import { parseLevel3 } from '$lib/parsers/nexrad-l3/level3';
import {
	parseMesocyclones,
	parseStormCells,
	type Mesocyclone,
	type StormCell
} from '$lib/parsers/nexrad-l3/storms';
import { L3_BUCKET_URL, l3KeyTimeMs, l3Prefixes, l3SiteId, nearestL3Key } from './l3Keys';

export interface StormProducts {
	cells: StormCell[];
	mesos: Mesocyclone[];
	/** Volume start of the NST that was used, epoch ms; null when none matched. */
	volTimeMs: number | null;
	downloadedBytes: number;
	/** 'ok' with data, 'no-data' (nothing for this volume), 'unavailable' (network/format failure),
	 * 'not-applicable' (site id is not a NEXRAD feed id). */
	status: 'ok' | 'no-data' | 'unavailable' | 'not-applicable';
}

// Parsed products by bucket key. The files are immutable, so a different elevation / a reopened
// toggle never downloads again.
const cache = new Map<
	string,
	Promise<{ cells: StormCell[]; mesos: Mesocyclone[]; bytes: number }>
>();
export function clearL3Cache(): void {
	cache.clear();
}

async function findKey(site: string, product: string, scanMs: number): Promise<string | null> {
	const tol = 3 * 60_000;
	const lists = await Promise.all(
		l3Prefixes(site, product, scanMs, tol).map((p) =>
			listS3Objects(L3_BUCKET_URL, p, (k) => {
				const t = l3KeyTimeMs(k);
				return t === null ? null : new Date(t);
			})
		)
	);
	return nearestL3Key(
		lists.flat().map((o) => o.key),
		scanMs
	);
}

function load(key: string, kind: 'nst' | 'nmd') {
	let p = cache.get(key);
	if (!p) {
		p = (async () => {
			const { bytes } = await fetchS3ObjectBytes(L3_BUCKET_URL, key);
			const product = await parseLevel3(bytes);
			return kind === 'nst'
				? { cells: parseStormCells(product), mesos: [], bytes: bytes.byteLength }
				: { cells: [], mesos: parseMesocyclones(product), bytes: bytes.byteLength };
		})();
		cache.set(key, p);
		// A failed load must not poison the cache.
		p.catch(() => cache.delete(key));
	}
	return p;
}

/**
 * NST + NMD for the Level II volume that starts at `scanMs`, straight from the public bucket.
 * Never throws for network/data problems (the layer is optional); only an abort rethrows.
 */
export async function loadStormProducts(
	siteCode: string,
	scanMs: number,
	signal?: AbortSignal
): Promise<StormProducts> {
	const empty = (status: StormProducts['status']): StormProducts => ({
		cells: [],
		mesos: [],
		volTimeMs: null,
		downloadedBytes: 0,
		status
	});
	const site = l3SiteId(siteCode);
	if (!site) return empty('not-applicable');
	try {
		const [nstKey, nmdKey] = await Promise.all([
			findKey(site, 'NST', scanMs),
			findKey(site, 'NMD', scanMs)
		]);
		signal?.throwIfAborted();
		if (!nstKey && !nmdKey) return empty('no-data');
		// The two products are independent: a bad NMD must not hide the cells.
		const [nst, nmd] = await Promise.all([
			nstKey ? load(nstKey, 'nst').catch(() => null) : null,
			nmdKey ? load(nmdKey, 'nmd').catch(() => null) : null
		]);
		signal?.throwIfAborted();
		if (!nst && !nmd) return empty('unavailable');
		return {
			cells: nst?.cells ?? [],
			mesos: nmd?.mesos ?? [],
			volTimeMs: nstKey ? l3KeyTimeMs(nstKey) : nmdKey ? l3KeyTimeMs(nmdKey) : null,
			downloadedBytes: (nst?.bytes ?? 0) + (nmd?.bytes ?? 0),
			status: 'ok'
		};
	} catch (e) {
		if (signal?.aborted) throw e;
		return empty('unavailable');
	}
}
