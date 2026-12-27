import { describe, it, expect } from 'vitest';
import { getCell } from '$lib/domain/cells';
import { makeScan } from '$lib/render/scanFixtures';
import {
	computeAccumulate,
	computeAccumulateAsync,
	DEFAULT_INTERVAL_MS,
	MAX_AUTO_INTERVAL_MS
} from './accumulate';
import { dbzToRainRate } from './rainRate';

const WIDE = { beamWidthDeg: 1, bottomM: -100_000, topM: 100_000 };
const R30 = dbzToRainRate(30); // mm/h at dBZ 30, default Z-R
const INTERVAL_H = DEFAULT_INTERVAL_MS / 3_600_000;

function frame(timeMs: number) {
	return {
		timeMs,
		scans: [makeScan({ numRays: 4, numGates: 3, gateLengthM: 1000, angleDeg: 0, fill: () => 30 })]
	};
}

describe('computeAccumulate', () => {
	it('a single observation accumulates one interval of rain', () => {
		const { scan, unit } = computeAccumulate([frame(0)], WIDE);
		expect(unit).toBe('mm');
		// mean rate R30 over the default interval (5 min)
		expect(getCell(scan.cells, 0, 1).value).toBeCloseTo(INTERVAL_H * R30, 6);
	});

	it('two observations 5 min apart sum their contributions', () => {
		const t1 = DEFAULT_INTERVAL_MS; // exactly one interval later
		const { scan } = computeAccumulate([frame(0), frame(t1)], WIDE);
		// frame0 Δt = min(interval, t1-0) = interval; frame1 (last) Δt = interval
		expect(getCell(scan.cells, 0, 1).value).toBeCloseTo(2 * INTERVAL_H * R30, 6);
	});

	it('caps the per-observation duration at the interval across a large gap', () => {
		const bigGap = 60 * 60 * 1000; // 1 h gap, far beyond the 5-min interval
		const { scan } = computeAccumulate([frame(0), frame(bigGap)], {
			...WIDE,
			intervalMs: DEFAULT_INTERVAL_MS
		});
		// both capped at interval → still 2·interval·R, not 1h+interval
		expect(getCell(scan.cells, 0, 1).value).toBeCloseTo(2 * INTERVAL_H * R30, 6);
	});

	const minutes = (list: number[]) => list.map((m) => frame(m * 60_000));
	const mm = (list: number[]) =>
		getCell(computeAccumulate(minutes(list), WIDE).scan.cells, 0, 1).value;

	it('counts the whole time between volumes more than 5 min apart', () => {
		expect(mm([0, 6, 12, 18])).toBeCloseTo((24 / 60) * R30, 5);
		expect(mm([0, 10, 20])).toBeCloseTo((30 / 60) * R30, 5);
	});

	it('does not fill a real data gap', () => {
		// 6 + 6 + capped gap (12) + 6 + last (6)
		expect(mm([0, 6, 12, 120, 126])).toBeCloseTo((36 / 60) * R30, 5);
	});

	it('limits what sparse observations can represent', () => {
		expect(mm([0, 180])).toBeCloseTo(((2 * MAX_AUTO_INTERVAL_MS) / 3_600_000) * R30, 5);
	});

	it('gives the same result in slices, reports progress and stops when aborted', async () => {
		const frames = minutes([0, 6, 12]);
		const seen: number[] = [];
		const control = new AbortController();
		const sliced = await computeAccumulateAsync(frames, WIDE, control.signal, (n) => seen.push(n));
		expect(sliced).toEqual(computeAccumulate(frames, WIDE));
		expect(seen).toEqual([1, 2, 3]);

		const pending = computeAccumulateAsync(frames, WIDE, control.signal, () => control.abort());
		expect(await pending).toBeNull();
	});

	it('marks cells with no echoes no-data', () => {
		const { scan } = computeAccumulate([frame(0)], {
			beamWidthDeg: 1,
			bottomM: 50_000,
			topM: 60_000
		});
		expect(getCell(scan.cells, 0, 1).flag).toBe('no-data');
	});
});
