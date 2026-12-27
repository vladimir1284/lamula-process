import { describe, it, expect } from 'vitest';
import { getCell } from '$lib/domain/cells';
import { makeScan } from '$lib/render/scanFixtures';
import { beamHeightM } from '$lib/geo/height';
import { computeVil, VIL_C1_DEFAULT, VIL_C2_DEFAULT } from './vil';

const WIDE = { bottomM: 0, topM: 100_000 };
const GATE = 50;
const GROUND_M = GATE * 1000;

const sweep = (angleDeg: number, dbz: number, numGates = 80) =>
	makeScan({ numRays: 4, numGates, gateLengthM: 1000, angleDeg, fill: () => dbz });
const linear = (dbz: number) => Math.pow(10, dbz / 10);
/** Beam-centre height of a tilt above the ground point under test. */
const heightAt = (angleDeg: number, siteAltM = 0) =>
	beamHeightM(GROUND_M / Math.cos((angleDeg * Math.PI) / 180), angleDeg, siteAltM);
/** Independent VIL of one layer. */
const layer = (z: number, thicknessM: number, c1 = VIL_C1_DEFAULT, c2 = VIL_C2_DEFAULT) =>
	(c1 * Math.pow(z, c2) * thicknessM) / 1000;
const vilAt = (scans: Parameters<typeof computeVil>[0], opts: Parameters<typeof computeVil>[1]) =>
	getCell(computeVil(scans, opts).scan.cells, 0, GATE);

describe('computeVil', () => {
	it('counts a repeated tilt once, keeping the longest-range sweep', () => {
		const long = sweep(0.5, 40);
		const high = sweep(1.5, 40);
		const once = computeVil([long, high], WIDE).scan.cells.values;
		expect(computeVil([sweep(0.48, 20, 60), long, high, long], WIDE).scan.cells.values).toEqual(
			once
		);
	});

	it('emits a ground-range scan in kg/m²', () => {
		const { scan, unit } = computeVil([sweep(0.5, 30)], WIDE);
		expect(scan.angleDeg).toBe(0);
		expect(unit).toBe('kg/m²');
	});

	it('extends the lowest echo down to the ground', () => {
		expect(vilAt([sweep(0.5, 30)], WIDE).value).toBeCloseTo(layer(linear(30), heightAt(0.5)), 5);
	});

	it('starts at the radar altitude, not at sea level', () => {
		expect(vilAt([sweep(0.5, 30)], { ...WIDE, siteAltM: 800 }).value).toBeCloseTo(
			layer(linear(30), heightAt(0.5, 800) - 800),
			5
		);
	});

	it('integrates between beam centres with the mean linear Z, without overlap', () => {
		const expected =
			layer(linear(30), heightAt(0.5)) +
			layer((linear(30) + linear(40)) / 2, heightAt(1.5) - heightAt(0.5));
		expect(vilAt([sweep(0.5, 30), sweep(1.5, 40)], WIDE).value).toBeCloseTo(expected, 5);
	});

	it('does not grow when a uniform column is sampled by more tilts', () => {
		const few = vilAt([sweep(0.5, 40), sweep(2.5, 40)], WIDE).value;
		const many = vilAt(
			[0.5, 1, 1.5, 2, 2.5].map((a) => sweep(a, 40)),
			WIDE
		).value;
		expect(many).toBeCloseTo(few, 4);
	});

	it('clips layers to the height band', () => {
		const h = heightAt(1.5);
		const band = { bottomM: 200, topM: h - 300 };
		expect(vilAt([sweep(1.5, 30)], band).value).toBeCloseTo(layer(linear(30), h - 500), 5);
	});

	it('caps reflectivity at 56 dBZ unless told otherwise', () => {
		const s = [sweep(0.5, 65)];
		const h = heightAt(0.5);
		expect(vilAt(s, WIDE).value).toBeCloseTo(layer(linear(56), h), 4);
		expect(vilAt(s, { ...WIDE, maxDbz: 60 }).value).toBeCloseTo(layer(linear(60), h), 4);
		expect(vilAt(s, { ...WIDE, maxDbz: null }).value).toBeCloseTo(layer(linear(65), h), 4);
	});

	it('honours configurable C1/C2', () => {
		expect(vilAt([sweep(0.5, 30)], { ...WIDE, c1: 0.01, c2: 0.5 }).value).toBeCloseTo(
			layer(linear(30), heightAt(0.5), 0.01, 0.5),
			5
		);
	});

	it('marks columns with nothing inside the band as no-data', () => {
		expect(vilAt([sweep(0.5, 30)], { bottomM: 50_000, topM: 60_000 }).flag).toBe('no-data');
	});
});
