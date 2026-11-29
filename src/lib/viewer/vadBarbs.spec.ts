import { describe, it, expect } from 'vitest';
import type { Channel } from '$lib/domain/types';
import { makeScan } from '$lib/render/scanFixtures';
import { computeVadProfile, binVadLevels } from '$lib/products/vadProfile';
import {
	vadBarbEntries,
	columnSpacingPx,
	columnStride,
	hiddenLevelCount,
	COLUMN_SPACING_PX,
	COLUMN_MIN_SPACING_PX
} from './vadBarbs';

const DEG = Math.PI / 180;

function velocityChannel(vx: number, vy: number): Channel {
	return {
		id: 0,
		moment: 'V',
		beamWidthDeg: 1,
		scans: [0.5, 1.5, 2.5].map((elev) => {
			const cosE = Math.cos(elev * DEG);
			return makeScan({
				numRays: 16,
				numGates: 4,
				gateLengthM: 1000,
				angleDeg: elev,
				fill: (r) => {
					const az = r * (360 / 16) * DEG;
					return vx * cosE * Math.sin(az) + vy * cosE * Math.cos(az);
				}
			});
		})
	};
}

describe('vadBarbEntries', () => {
	const profile = computeVadProfile(velocityChannel(10, 5));

	it('matches the VadProfileResult levels the panel table shows (same bin step)', () => {
		const expected = binVadLevels(profile.levels, '1km');
		const entries = vadBarbEntries(profile.levels, '1km');
		expect(entries.length).toBe(expected.length);
		expect(entries.length).toBeGreaterThan(0);
		entries.forEach((e, i) => {
			expect(e.heightM).toBe(expected[i].heightM);
			expect(e.speedKts).toBe(expected[i].speedKts);
			expect(e.directionDeg).toBe(expected[i].directionDeg);
		});
	});

	it('is ordered bottom-up by height', () => {
		const h = vadBarbEntries(profile.levels).map((e) => e.heightM);
		expect(h).toEqual([...h].sort((a, b) => a - b));
	});

	it('yields nothing for an empty profile', () => {
		expect(vadBarbEntries([])).toEqual([]);
	});
});

describe('columnSpacingPx', () => {
	it('keeps full spacing when there is room', () => {
		expect(columnSpacingPx(10, 1000)).toBe(COLUMN_SPACING_PX);
	});
	it('squeezes the column to fit a small window', () => {
		const s = columnSpacingPx(15, 250);
		expect(s).toBeLessThan(COLUMN_SPACING_PX);
		expect(s).toBeGreaterThanOrEqual(COLUMN_MIN_SPACING_PX);
	});
	it('never goes below the readable minimum', () => {
		expect(columnSpacingPx(15, 40)).toBe(COLUMN_MIN_SPACING_PX);
	});
	it('handles a single level and a non-finite room', () => {
		expect(columnSpacingPx(1, 10)).toBe(COLUMN_SPACING_PX);
		expect(columnSpacingPx(5, NaN)).toBe(COLUMN_SPACING_PX);
	});
});

describe('columnStride', () => {
	it('draws every level when they fit', () => {
		expect(columnStride(10, 1000)).toBe(1);
		expect(columnStride(1, 5)).toBe(1);
		expect(columnStride(5, NaN)).toBe(1);
	});
	it('thins levels when even the minimum spacing does not fit', () => {
		// room 64 -> (64-22-14)/12 = 2 -> 3 barbs fit; 13 levels -> every 5th
		const s = columnStride(13, 64);
		expect(s).toBeGreaterThan(1);
		expect(Math.ceil(13 / s)).toBeLessThanOrEqual(3);
	});
});

describe('hiddenLevelCount', () => {
	it('is 0 when nothing is thinned', () => {
		expect(hiddenLevelCount(13, 1)).toBe(0);
		expect(hiddenLevelCount(0, 3)).toBe(0);
	});
	it('counts the levels the stride skips', () => {
		expect(hiddenLevelCount(13, 7)).toBe(11); // rows 0 and 7 shown
		expect(hiddenLevelCount(10, 3)).toBe(6); // rows 0,3,6,9 shown
	});
});
