import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseGlmFlashes, filterFlashes, GLM_TIME_OFFSET_ATTRS } from './parseGlm';
import { decodeValues } from '$lib/parsers/netcdf4';

const FIXTURE =
	'test-fixtures/external/glm/OR_GLM-L2-LCFA_G19_s20261001200000_e20261001200200_c20261001200216.nc';
const START = Date.UTC(2026, 3, 10, 12, 0, 0);

describe('decodeValues', () => {
	it('reinterprets _Unsigned int16, applies fill then scale/offset', () => {
		const raw = Int16Array.from([-1, 100, -32768]);
		const out = decodeValues(raw, '<i2', {
			_Unsigned: 'true',
			_FillValue: [-1],
			scale_factor: [0.5],
			add_offset: [-5]
		});
		expect(out[0]).toBeNaN();
		expect(out[1]).toBe(45);
		expect(out[2]).toBe(32768 * 0.5 - 5);
	});
});

describe('GLM_TIME_OFFSET_ATTRS fallback', () => {
	it('decodes raw int16 offsets (no file attributes) into the -5..20 s range', () => {
		// Raw values as seen on real files whose attributes jsfive did not return.
		const raw = Int16Array.from([-32702, 0, 31741, -1]);
		const out = decodeValues(raw, '<i2', GLM_TIME_OFFSET_ATTRS);
		for (const v of out) {
			expect(v).toBeGreaterThanOrEqual(-5);
			expect(v).toBeLessThanOrEqual(20.001);
		}
		expect(out[1]).toBeCloseTo(-5, 6);
		expect(out[0]).toBeCloseTo((65536 - 32702) * 0.00038147560553625226 - 5, 6);
	});
});

describe('parseGlmFlashes (real GOES-19 GLM file)', () => {
	it('reads 80 flashes with coherent coordinates and times inside the 20 s file', async () => {
		const bytes = new Uint8Array(readFileSync(FIXTURE));
		const flashes = await parseGlmFlashes(bytes);
		expect(flashes).toHaveLength(80);
		expect(flashes[0].lat).toBeCloseTo(4.1069, 3);
		expect(flashes[0].lon).toBeCloseTo(-80.389, 2);
		for (const f of flashes) {
			expect(f.lat).toBeGreaterThanOrEqual(-90);
			expect(f.lat).toBeLessThanOrEqual(90);
			expect(f.timeMs).toBeGreaterThan(START - 1000);
			expect(f.timeMs).toBeLessThan(START + 21_000);
		}
	});

	it('filters by quality, time and bbox', async () => {
		const flashes = await parseGlmFlashes(new Uint8Array(readFileSync(FIXTURE)));
		const all = filterFlashes(flashes, {
			startMs: START - 1000,
			endMs: START + 21_000,
			bbox: [-180, -90, 180, 90],
			goodOnly: false
		});
		const good = filterFlashes(flashes, {
			startMs: START - 1000,
			endMs: START + 21_000,
			bbox: [-180, -90, 180, 90]
		});
		expect(all).toHaveLength(80);
		expect(good.length).toBeLessThan(80);
		expect(good.every((f) => f.quality === 0)).toBe(true);
		expect(
			filterFlashes(flashes, { startMs: 0, endMs: 1, bbox: [-180, -90, 180, 90] })
		).toHaveLength(0);
	});

	it('rejects a non-GLM file', async () => {
		await expect(parseGlmFlashes(new Uint8Array(64))).rejects.toThrow();
	});
});

describe('parseGlmFlashes (file whose attributes jsfive does not return)', () => {
	// Regression: on this real GOES-19 file jsfive yields no attributes for the time offsets, so
	// raw int16 values used to decode to hours off the file's own 20 s window.
	it('still places every flash inside the 20 s file window', async () => {
		const name = 'OR_GLM-L2-LCFA_G19_s20262071138400_e20262071139000_c20262071139017.nc';
		const bytes = new Uint8Array(readFileSync('test-fixtures/external/glm/' + name));
		const flashes = await parseGlmFlashes(bytes);
		const start = Date.UTC(2026, 6, 26, 11, 38, 40);
		expect(flashes.length).toBeGreaterThan(0);
		for (const f of flashes) {
			expect(f.timeMs).toBeGreaterThan(start - 6000);
			expect(f.timeMs).toBeLessThan(start + 26000);
		}
	});
});
