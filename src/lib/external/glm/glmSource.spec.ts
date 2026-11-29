import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadGlmFlashes, clearGlmCache } from './glmSource';

const KEY =
	'GLM-L2-LCFA/2026/100/12/OR_GLM-L2-LCFA_G19_s20261001200000_e20261001200200_c20261001200216.nc';
const BYTES = readFileSync('test-fixtures/external/glm/' + KEY.split('/').pop());
const T0 = Date.UTC(2026, 3, 10, 12, 0, 0);
const WORLD: [number, number, number, number] = [-180, -90, 180, 90];

function listing(keys: string[]): string {
	return (
		'<ListBucketResult><IsTruncated>false</IsTruncated>' +
		keys.map((k) => `<Contents><Key>${k}</Key><Size>1</Size></Contents>`).join('') +
		'</ListBucketResult>'
	);
}

let calls: string[];
function stubFetch(handler: (url: string) => Response | Promise<Response>) {
	calls = [];
	vi.stubGlobal(
		'fetch',
		vi.fn(async (input: string | URL) => {
			const url = String(input);
			calls.push(url);
			return handler(url);
		})
	);
}

beforeEach(() => clearGlmCache());
afterEach(() => vi.unstubAllGlobals());

describe('loadGlmFlashes', () => {
	it('lists, downloads, parses and filters; second call hits the cache', async () => {
		stubFetch((url) =>
			url.includes('list-type')
				? new Response(listing([KEY]))
				: new Response(BYTES, { status: 200 })
		);
		const r = await loadGlmFlashes({ startMs: T0, endMs: T0 + 20_000, bbox: WORLD });
		expect(r.satellite).toBe('G19');
		expect(r.downloaded).toBe(1);
		expect(r.downloadedBytes).toBe(BYTES.byteLength);
		expect(r.flashes.length).toBeGreaterThan(0);

		const before = calls.filter((c) => !c.includes('list-type')).length;
		const again = await loadGlmFlashes({ startMs: T0, endMs: T0 + 20_000, bbox: WORLD });
		expect(calls.filter((c) => !c.includes('list-type')).length).toBe(before);
		expect(again.downloaded).toBe(0);
		expect(again.flashes).toHaveLength(r.flashes.length);
	});

	it('picks the GOES-16 bucket for a pre-handover date', async () => {
		stubFetch((url) => new Response(url.includes('list-type') ? listing([]) : ''));
		await loadGlmFlashes({
			startMs: Date.UTC(2024, 5, 1),
			endMs: Date.UTC(2024, 5, 1, 0, 5),
			bbox: WORLD
		});
		expect(calls[0]).toContain('noaa-goes16');
	});

	it('falls back to the other satellite when the first has no files', async () => {
		stubFetch((url) =>
			url.includes('noaa-goes19') && url.includes('list-type')
				? new Response(listing([]))
				: url.includes('list-type')
					? new Response(listing([KEY.replace('G19', 'G16')]))
					: new Response(BYTES)
		);
		const r = await loadGlmFlashes({ startMs: T0, endMs: T0 + 20_000, bbox: WORLD });
		expect(r.satellite).toBe('G16');
		expect(r.flashes.length).toBeGreaterThan(0);
	});

	it('offline: resolves empty without throwing', async () => {
		stubFetch(() => {
			throw new TypeError('Failed to fetch');
		});
		const r = await loadGlmFlashes({ startMs: T0, endMs: T0 + 20_000, bbox: WORLD });
		expect(r).toMatchObject({ flashes: [], satellite: null, downloaded: 0 });
	});

	it('corrupt file: counted as failed, layer keeps the rest', async () => {
		stubFetch((url) =>
			url.includes('list-type') ? new Response(listing([KEY])) : new Response(new Uint8Array(32))
		);
		const r = await loadGlmFlashes({ startMs: T0, endMs: T0 + 20_000, bbox: WORLD });
		expect(r.failed).toBe(1);
		expect(r.flashes).toEqual([]);
	});
});
