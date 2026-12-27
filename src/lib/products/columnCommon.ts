import type { Scan } from '$lib/domain/types';
import { rayCentersDeg } from '$lib/render/scanSample';

/**
 * Shared scaffolding for the "column" derived products (echo tops, column max, VIL): all consume
 * every elevation PPI of one channel and collapse it, per ground-range gate, into a single
 * ground-range polar scan. This is the same projection CAPPI does (`round(R·cosθ)`), factored out
 * so tops/maxs/vil don't each re-derive the grid dimensions and output-scan boilerplate.
 */

export interface ColumnGridDims {
	/** Scan with the most rays (first one on ties), used as the ray/geometry reference. */
	ref: Scan;
	numRays: number;
	/** Widest gate count across elevations; every ground gate (≤ source gate) has a home. */
	numGates: number;
}

export function columnGridDims(scans: Scan[]): ColumnGridDims {
	if (scans.length === 0) throw new Error('column product: no scans');
	// The finest azimuth grid, so no source ray is dropped when sweeps have different ray counts
	// (NEXRAD: 720 rays at the low tilts, 360 at the high ones).
	const ref = scans.reduce((best, s) => (s.numRays > best.numRays ? s : best));
	const numGates = scans.reduce((m, s) => Math.max(m, s.numGates), 0);
	return { ref, numRays: ref.numRays, numGates };
}

/**
 * For each reference ray, the index of the source ray nearest in azimuth, or -1 when the source
 * did not sweep that direction. Null when no ray overlaps (the scan must be skipped).
 *
 * Matching by azimuth rather than by index is required: ray counts differ between tilts, and
 * NEXRAD sweeps start at an arbitrary azimuth. "Nearest" is accepted up to one ray spacing of the
 * coarser of the two scans, so a sector scan does not bleed outside its sector.
 */
export function alignRays(ref: Scan, s: Scan): Int32Array | null {
	const refAz = rayCentersDeg(ref);
	const srcAz = s === ref ? refAz : rayCentersDeg(s);
	const order = Array.from(srcAz.keys()).sort((i, j) => srcAz[i] - srcAz[j]);
	const n = order.length;
	const maxGapDeg = Math.max(medianSpacingDeg(refAz), medianSpacingDeg(srcAz)) + 1e-3;
	const rays = new Int32Array(refAz.length).fill(-1);
	let any = false;
	for (let a = 0; a < refAz.length; a++) {
		// Same index wins ties, so identically laid out scans map one to one.
		let best = a < n ? a : -1;
		let bestGap = best < 0 ? Infinity : angularGapDeg(refAz[a], srcAz[best]);
		let lo = 0;
		let hi = n;
		while (lo < hi) {
			const mid = (lo + hi) >> 1;
			if (srcAz[order[mid]] < refAz[a]) lo = mid + 1;
			else hi = mid;
		}
		for (const k of n > 0 ? [(lo + n - 1) % n, lo % n] : []) {
			const gap = angularGapDeg(refAz[a], srcAz[order[k]]);
			if (gap < bestGap) {
				best = order[k];
				bestGap = gap;
			}
		}
		if (bestGap <= maxGapDeg) {
			rays[a] = best;
			any = true;
		}
	}
	return any ? rays : null;
}

/** Sweeps closer than this in elevation are repeats of one tilt, not separate layers. */
const SAME_TILT_DEG = 0.2;

/**
 * One scan per tilt. NEXRAD repeats low tilts within a volume (surveillance + Doppler cuts, and
 * extra low sweeps), which a vertical integral would count as additional layers. Keeps the
 * longest-range scan of each tilt, the first one on ties.
 */
export function uniqueTilts(scans: Scan[]): Scan[] {
	const kept: Scan[] = [];
	let tiltDeg = -Infinity;
	for (const s of [...scans].sort((a, b) => a.angleDeg - b.angleDeg)) {
		if (s.angleDeg - tiltDeg >= SAME_TILT_DEG) {
			kept.push(s);
			tiltDeg = s.angleDeg;
		} else if (reachM(s) > reachM(kept[kept.length - 1])) {
			kept[kept.length - 1] = s;
		}
	}
	return kept;
}

function reachM(s: Scan): number {
	return s.rangeToFirstGateM + s.numGates * s.gateLengthM;
}

function angularGapDeg(a: number, b: number): number {
	const d = Math.abs(a - b) % 360;
	return d > 180 ? 360 - d : d;
}

function medianSpacingDeg(az: Float64Array): number {
	if (az.length < 2) return 1;
	const sorted = az.slice().sort();
	const gaps = sorted.map((v, i) => angularGapDeg(v, sorted[(i + 1) % sorted.length])).sort();
	return gaps[gaps.length >> 1];
}

/**
 * Wrap a filled `Cells` grid into a ground-range output scan. `angleDeg` is 0: the gate index is
 * already ground range, so the raster path must not re-project by an elevation cosine.
 */
export function finalizeGroundScan(dims: ColumnGridDims, cells: Scan['cells']): Scan {
	const { ref, numRays, numGates } = dims;
	return {
		id: ref.id,
		angleDeg: 0,
		rangeToFirstGateM: ref.rangeToFirstGateM,
		gateLengthM: ref.gateLengthM,
		numRays,
		numGates,
		rayStartAnglesDeg: ref.rayStartAnglesDeg.slice(),
		rayStopAnglesDeg: ref.rayStopAnglesDeg.slice(),
		cells
	};
}
