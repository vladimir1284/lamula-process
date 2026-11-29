import { listS3Objects, fetchS3ObjectBytes } from '$lib/aws-explorer/s3ListObjects';
import {
	bucketUrl,
	glmKeyStartMs,
	hourPrefixes,
	keysInWindow,
	satellitesForTime,
	type GoesSatellite
} from './glmKeys';
import { parseGlmFlashes, filterFlashes, type Flash } from './parseGlm';

export interface GlmLoadResult {
	flashes: Flash[];
	satellite: GoesSatellite | null;
	/** Files downloaded for this window (cache hits excluded). */
	downloaded: number;
	downloadedBytes: number;
	/** Files that failed to download/parse; the layer still shows what did load. */
	failed: number;
}

export interface GlmLoadOptions {
	startMs: number;
	endMs: number;
	/** [west, south, east, north] degrees. */
	bbox: [number, number, number, number];
	concurrency?: number;
	signal?: AbortSignal;
}

// Parsed flashes per bucket+key: changing elevation, reopening the toggle or panning never
// re-downloads a file that was already read (the files are immutable once published).
const flashCache = new Map<string, Flash[]>();
export function clearGlmCache(): void {
	flashCache.clear();
}

async function listWindowKeys(
	sat: GoesSatellite,
	startMs: number,
	endMs: number
): Promise<string[]> {
	const lists = await Promise.all(
		hourPrefixes(startMs, endMs).map((p) =>
			listS3Objects(bucketUrl(sat), p, (k) => {
				const t = glmKeyStartMs(k);
				return t === null ? null : new Date(t);
			})
		)
	);
	return keysInWindow(
		lists.flat().map((o) => o.key),
		startMs,
		endMs
	);
}

async function pool<T>(items: T[], limit: number, worker: (x: T) => Promise<void>): Promise<void> {
	let next = 0;
	const run = async () => {
		while (next < items.length) await worker(items[next++]);
	};
	await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
}

/**
 * Flashes inside [startMs, endMs] and the bbox, straight from the public AWS bucket. Never throws
 * for network/data problems: the layer is optional, so any failure degrades to fewer (or zero)
 * flashes plus counters the caller can show in a notice. Only an abort rethrows.
 */
export async function loadGlmFlashes(opts: GlmLoadOptions): Promise<GlmLoadResult> {
	const { startMs, endMs, bbox, signal } = opts;
	const result: GlmLoadResult = {
		flashes: [],
		satellite: null,
		downloaded: 0,
		downloadedBytes: 0,
		failed: 0
	};

	let sat: GoesSatellite | null = null;
	let keys: string[] = [];
	for (const candidate of satellitesForTime(startMs)) {
		try {
			keys = await listWindowKeys(candidate, startMs, endMs);
		} catch {
			continue;
		}
		if (keys.length > 0) {
			sat = candidate;
			break;
		}
	}
	signal?.throwIfAborted();
	if (!sat) return result;
	result.satellite = sat;

	const all: Flash[] = [];
	await pool(keys, opts.concurrency ?? 6, async (key) => {
		signal?.throwIfAborted();
		const cacheKey = sat + key;
		let flashes = flashCache.get(cacheKey);
		if (!flashes) {
			try {
				const { bytes } = await fetchS3ObjectBytes(bucketUrl(sat!), key);
				flashes = await parseGlmFlashes(bytes);
				flashCache.set(cacheKey, flashes);
				result.downloaded++;
				result.downloadedBytes += bytes.byteLength;
			} catch {
				result.failed++;
				return;
			}
		}
		all.push(...flashes);
	});
	signal?.throwIfAborted();

	result.flashes = filterFlashes(all, { startMs, endMs, bbox });
	return result;
}
