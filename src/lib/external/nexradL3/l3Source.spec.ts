import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { l3KeyTimeMs, l3Prefixes, l3SiteId, nearestL3Key } from './l3Keys';
import { clearL3Cache, loadStormProducts } from './l3Source';

const DIR = 'test-fixtures/observations/nexrad-l3/';
const NST = 'ICT_NST_2026_07_10_05_07_19';
const NMD = 'ICT_NMD_2026_07_10_05_07_19';
const T0 = Date.UTC(2026, 6, 10, 5, 7, 19);

describe('keys', () => {
	it('maps site codes to feed ids', () => {
		expect(l3SiteId('KBYX')).toBe('BYX');
		expect(l3SiteId('TJUA')).toBe('JUA');
		expect(l3SiteId('ICT')).toBe('ICT');
		expect(l3SiteId('rd1')).toBe('RD1'); // INSMET codes look like feed ids; the L2 gate is upstream
		expect(l3SiteId('SABANA')).toBeNull();
	});
	it('parses key times', () => {
		expect(l3KeyTimeMs(NST)).toBe(T0);
		expect(l3KeyTimeMs('garbage')).toBeNull();
	});
	it('covers the neighbouring hour near a boundary', () => {
		const t = Date.UTC(2026, 6, 10, 5, 59, 0);
		expect(l3Prefixes('ICT', 'NST', t, 180_000)).toEqual([
			'ICT_NST_2026_07_10_05',
			'ICT_NST_2026_07_10_06'
		]);
	});
	it('picks the nearest key within tolerance only', () => {
		const keys = ['ICT_NST_2026_07_10_05_02_00', NST, 'ICT_NST_2026_07_10_05_12_00'];
		expect(nearestL3Key(keys, T0 + 20_000)).toBe(NST);
		expect(nearestL3Key(keys.slice(0, 2), T0 + 4 * 60_000)).toBeNull();
	});
});

function listing(keys: string[]): string {
	return (
		'<ListBucketResult><IsTruncated>false</IsTruncated>' +
		keys.map((k) => `<Contents><Key>${k}</Key><Size>1</Size></Contents>`).join('') +
		'</ListBucketResult>'
	);
}

describe('loadStormProducts', () => {
	let calls: string[];
	function stub(handler: (url: string) => Response) {
		calls = [];
		vi.stubGlobal(
			'fetch',
			vi.fn(async (input: string | URL) => {
				calls.push(String(input));
				return handler(String(input));
			})
		);
	}
	beforeEach(() => clearL3Cache());
	afterEach(() => vi.unstubAllGlobals());

	const happy = (url: string) => {
		if (url.includes('list-type')) {
			return new Response(url.includes('_NST_') ? listing([NST]) : listing([NMD]));
		}
		return new Response(readFileSync(DIR + (url.endsWith(NST) ? NST : NMD)));
	};

	it('combines NST cells and NMD mesocyclones, then serves the second call from cache', async () => {
		stub(happy);
		const r = await loadStormProducts('KICT', T0 + 5000);
		expect(r.status).toBe('ok');
		expect(r.cells).toHaveLength(38);
		expect(r.mesos).toHaveLength(5);
		expect(r.volTimeMs).toBe(T0);
		const downloads = calls.filter((c) => !c.includes('list-type')).length;
		expect(downloads).toBe(2);
		await loadStormProducts('KICT', T0 + 5000);
		expect(calls.filter((c) => !c.includes('list-type')).length).toBe(2);
	});
	it('no-data when the bucket has nothing for that volume', async () => {
		stub(() => new Response(listing([])));
		expect((await loadStormProducts('KICT', T0)).status).toBe('no-data');
	});
	it('unavailable when offline, never throws', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => {
				throw new TypeError('offline');
			})
		);
		expect((await loadStormProducts('KICT', T0)).status).toBe('unavailable');
	});
	it('corrupt file gives unavailable, not an exception', async () => {
		stub((url) =>
			url.includes('list-type')
				? new Response(url.includes('_NST_') ? listing([NST]) : listing([]))
				: new Response(new Uint8Array(200))
		);
		expect((await loadStormProducts('KICT', T0)).status).toBe('unavailable');
	});
	it('keeps the cells when only the NMD is bad', async () => {
		stub((url) => {
			if (url.includes('list-type')) {
				return new Response(url.includes('_NST_') ? listing([NST]) : listing([NMD]));
			}
			return url.endsWith(NST)
				? new Response(readFileSync(DIR + NST))
				: new Response(new Uint8Array(200));
		});
		const r = await loadStormProducts('KICT', T0);
		expect(r.status).toBe('ok');
		expect(r.cells).toHaveLength(38);
		expect(r.mesos).toEqual([]);
	});
	it('non NEXRAD site id is not applicable and does no network', async () => {
		stub(happy);
		expect((await loadStormProducts('SABANA', T0)).status).toBe('not-applicable');
		expect(calls).toHaveLength(0);
	});
});
