import type { Scan } from '$lib/domain/types';
import { createCells, cellFlagCode, CELL_FLAG_OK } from '$lib/domain/cells';
import { beamHeightRangeM } from '$lib/geo/height';
import { columnGridDims, alignRays, finalizeGroundScan } from './columnCommon';
import { dbzToRainRate, ZR_A_DEFAULT, ZR_B_DEFAULT } from './rainRate';
import type { ProductResult } from './types';

/**
 * Precipitation accumulation — port of `TAccumulate` / `TContributionScan`
 * (`legacy/Units/Accumulate.pas`, `ContributionScan.pas`).
 *
 *   accum_mm[cell] = Σ_obs ( Δt_hours(obs) · mean_over_beams( rainRate_mm/h ) )
 *
 * Per observation the rain rate (Z-R) of every gate in the height band `[bottomM, topM]` is
 * averaged onto its ground cell `round(R·cosθ)`, multiplied by that observation's time weight in
 * hours, and summed into the running total. The per-observation duration is
 * `Δt = min(cap, nextObsTime − obsTime)`, so a data gap does not over-accumulate. Legacy uses a
 * fixed 5 min cap, which loses rain whenever volumes are further apart (NEXRAD: 4 to 10 min).
 * By default the cap follows the data instead, see `autoTiming`; an explicit `intervalMs` keeps
 * the legacy behaviour. Output unit mm.
 *
 * Pure over frames `{ timeMs, scans }` (dBZ elevation scans of one channel) so it is testable
 * without the Observation/parser stack; the UI extracts frames from a `TimeSpan`.
 */

const MS_PER_HOUR = 3_600_000;
export const DEFAULT_INTERVAL_MS = 5 * 60 * 1000;
/** Longest time one observation may represent when the interval is automatic. */
export const MAX_AUTO_INTERVAL_MS = 15 * 60 * 1000;

/**
 * Typical spacing between observations (median), and the longest spacing still treated as
 * continuous rain rather than a gap: twice the typical one, so a single missing volume or a
 * switch to a slower scan strategy is covered. Both are limited to `MAX_AUTO_INTERVAL_MS`.
 */
function autoTiming(timesMs: number[]): { lastMs: number; capMs: number } {
	const gaps = timesMs
		.slice(1)
		.map((t, i) => t - timesMs[i])
		.filter((g) => g > 0)
		.sort((a, b) => a - b);
	const typical = gaps.length > 0 ? gaps[gaps.length >> 1] : DEFAULT_INTERVAL_MS;
	return {
		lastMs: Math.min(typical, MAX_AUTO_INTERVAL_MS),
		capMs: Math.min(typical * 2, MAX_AUTO_INTERVAL_MS)
	};
}

export interface AccumFrame {
	timeMs: number;
	/** dBZ elevation scans of the chosen channel for this observation. */
	scans: Scan[];
}

export interface AccumulateOptions {
	beamWidthDeg: number;
	bottomM: number;
	topM: number;
	siteAltM?: number;
	/** Z-R coefficients. */
	zrA?: number;
	zrB?: number;
	/** Fixed per-observation duration cap (ms). Default: derived from the observation times. */
	intervalMs?: number;
	/** End of accumulation window (ms). Default: last time + its representative duration. */
	stopTimeMs?: number;
}

export function computeAccumulate(frames: AccumFrame[], opts: AccumulateOptions): ProductResult {
	const steps = accumulateSteps(frames, opts);
	for (;;) {
		const step = steps.next();
		if (step.done) return step.value;
	}
}

/**
 * Same result as `computeAccumulate`, giving the event loop a turn after every observation so a
 * long series does not freeze the UI. Stays on this thread on purpose: a worker would need a copy
 * of every scan. Resolves to null if aborted.
 */
export async function computeAccumulateAsync(
	frames: AccumFrame[],
	opts: AccumulateOptions,
	signal: AbortSignal,
	onProgress?: (done: number, total: number) => void
): Promise<ProductResult | null> {
	const steps = accumulateSteps(frames, opts);
	for (;;) {
		await new Promise((resolve) => setTimeout(resolve));
		if (signal.aborted) return null;
		const step = steps.next();
		if (step.done) return step.value;
		onProgress?.(step.value, frames.length);
	}
}

/** Yields the number of observations processed so far. */
function* accumulateSteps(
	frames: AccumFrame[],
	opts: AccumulateOptions
): Generator<number, ProductResult, void> {
	const usable = frames.filter((f) => f.scans.length > 0).sort((a, b) => a.timeMs - b.timeMs);
	if (usable.length === 0) throw new Error('computeAccumulate: no frames with scans');

	const { lastMs, capMs } =
		opts.intervalMs === undefined
			? autoTiming(usable.map((f) => f.timeMs))
			: { lastMs: opts.intervalMs, capMs: opts.intervalMs };
	const capHours = capMs / MS_PER_HOUR;
	const zrA = opts.zrA ?? ZR_A_DEFAULT;
	const zrB = opts.zrB ?? ZR_B_DEFAULT;
	const siteAltM = opts.siteAltM ?? 0;
	// `dbzToRainRate` as a single exponential: two powers per gate dominated the run time.
	const rateAtZero = dbzToRainRate(0, zrA, zrB);
	const rateSlope = Math.LN10 / (10 * zrB);

	const startMs = usable[0].timeMs;
	const stopMs = opts.stopTimeMs ?? usable[usable.length - 1].timeMs + lastMs;

	// One grid for every frame: the scan strategy, and so the geometry, can change along the series.
	const dims = columnGridDims(usable.flatMap((f) => f.scans));
	const { ref, numRays, numGates } = dims;

	const total = new Float64Array(numRays * numGates);
	const touched = new Uint8Array(numRays * numGates);
	const sum = new Float64Array(numRays * numGates);
	const count = new Uint32Array(numRays * numGates);
	let skipped = 0;
	let lastStopMs = startMs;

	for (let i = 0; i < usable.length; i++) {
		const t = usable[i].timeMs;
		if (t > stopMs) break;
		if (t > lastStopMs) lastStopMs = t;
		let nextStopMs = i < usable.length - 1 ? usable[i + 1].timeMs : t + lastMs;
		if (nextStopMs > stopMs) nextStopMs = stopMs;
		let deltaHours = (nextStopMs - lastStopMs) / MS_PER_HOUR;
		if (deltaHours > capHours) deltaHours = capHours;
		lastStopMs = nextStopMs;
		if (deltaHours <= 0) continue;

		// Per-observation: mean rain rate onto each ground cell within the band.
		sum.fill(0);
		count.fill(0);
		for (const s of usable[i].scans) {
			const rays = alignRays(ref, s);
			if (!rays) {
				skipped++;
				continue;
			}
			// Beam height depends only on the gate: resolve the band once, then walk ray by ray,
			// which is the order cells are stored in.
			const cos = Math.cos((s.angleDeg * Math.PI) / 180);
			let firstGate = -1;
			let endGate = 0;
			for (let r = 0; r < s.numGates; r++) {
				const slant = s.rangeToFirstGateM + r * s.gateLengthM;
				const { min, max } = beamHeightRangeM(slant, s.angleDeg, opts.beamWidthDeg, siteAltM);
				if (max <= opts.bottomM) continue;
				if (min >= opts.topM) break;
				if (firstGate < 0) firstGate = r;
				endGate = r + 1;
			}
			if (firstGate < 0) continue;
			const { values, flags } = s.cells;
			for (let a = 0; a < numRays; a++) {
				if (rays[a] < 0) continue;
				const srcRow = rays[a] * s.numGates;
				const dstRow = a * numGates;
				for (let r = firstGate; r < endGate; r++) {
					if (flags[srcRow + r] !== CELL_FLAG_OK) continue;
					const dstIdx = dstRow + Math.round(r * cos);
					sum[dstIdx] += Math.exp(values[srcRow + r] * rateSlope) * rateAtZero;
					count[dstIdx] += 1;
				}
			}
		}
		for (let j = 0; j < total.length; j++) {
			if (count[j] > 0) {
				total[j] += deltaHours * (sum[j] / count[j]);
				touched[j] = 1;
			}
		}
		yield i + 1;
	}

	const cells = createCells(numRays, numGates);
	const noData = cellFlagCode('no-data');
	for (let i = 0; i < cells.values.length; i++) {
		if (touched[i]) {
			cells.values[i] = total[i];
			cells.flags[i] = CELL_FLAG_OK;
		} else {
			cells.flags[i] = noData;
		}
	}
	return { scan: finalizeGroundScan(dims, cells), unit: 'mm', skipped };
}
