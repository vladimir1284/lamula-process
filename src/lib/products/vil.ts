import type { Scan } from '$lib/domain/types';
import { createCells, cellFlagCode, CELL_FLAG_OK } from '$lib/domain/cells';
import { beamHeightM } from '$lib/geo/height';
import { columnGridDims, alignRays, uniqueTilts, finalizeGroundScan } from './columnCommon';
import type { ProductResult } from './types';

/**
 * VIL — Vertically Integrated Liquid.
 *
 *   VIL = C1 · Σ_layers ( Z^C2 · thickness_km ),   Z = 10^(dBZ/10)
 *
 * A layer spans the beam centres of two consecutive tilts and takes the mean of their linear Z
 * (a gate without echo counts as zero); the lowest echo is extended down to the ground. Layers are
 * clipped to the height band `[bottomM, topM]`. Repeated sweeps of one tilt count once
 * (`uniqueTilts`). Nothing is added above the highest beam. Output unit kg/m².
 *
 * This deliberately departs from `TVILScan` (`legacy/Units/VILScan.pas`), which adds the full beam
 * thickness of every tilt: neighbouring beams overlap far from the radar and leave gaps close to
 * it. Against the official NEXRAD digital VIL (product 134, five volumes, 20–230 km) the legacy
 * sum gave 0.88 to 1.35 times the official value depending on range; this one gives 0.85 to 0.96.
 * See `docs/validacion-vil.md`.
 *
 * `C1 = 0.00524` and `C2 = 0.57143` (≈ 4/7) are the legacy defaults; that same comparison supports
 * them (0.00344 gives about two thirds of the official VIL). `maxDbz` limits each layer's
 * reflectivity so hail is not counted as liquid water.
 *
 * Input moment must be reflectivity (legacy forces `unDBZ`); values are treated as dBZ.
 */

export const VIL_C1_DEFAULT = 0.00524;
export const VIL_C2_DEFAULT = 0.57143;
/** Hail cap used by the NWS VIL algorithm. */
export const VIL_MAX_DBZ_DEFAULT = 56;

export interface VilOptions {
	bottomM: number;
	topM: number;
	c1?: number;
	c2?: number;
	/** Layer reflectivity limit, dBZ. Null for no limit. */
	maxDbz?: number | null;
	siteAltM?: number;
}

export function computeVil(scans: Scan[], opts: VilOptions): ProductResult {
	const dims = columnGridDims(scans);
	const { ref, numRays, numGates } = dims;
	const c1 = opts.c1 ?? VIL_C1_DEFAULT;
	const c2 = opts.c2 ?? VIL_C2_DEFAULT;
	const maxDbz = opts.maxDbz === undefined ? VIL_MAX_DBZ_DEFAULT : opts.maxDbz;
	const maxZ = maxDbz === null ? Infinity : Math.pow(10, maxDbz / 10);
	const siteAltM = opts.siteAltM ?? 0;

	const size = numRays * numGates;
	const sum = new Float64Array(size);
	// Previous tilt seen by each column: linear Z (-1 before the first one) and beam-centre height.
	const prevZ = new Float64Array(size).fill(-1);
	const prevH = new Float64Array(size);
	let skipped = 0;

	for (const s of uniqueTilts(scans)) {
		const rays = alignRays(ref, s);
		if (!rays) {
			skipped++;
			continue;
		}
		const cos = Math.cos((s.angleDeg * Math.PI) / 180);
		// Source gate and beam-centre height above each ground gate; same for every ray.
		const gates = new Int32Array(numGates).fill(-1);
		const heights = new Float64Array(numGates);
		for (let g = 0; g < numGates; g++) {
			const slant = (ref.rangeToFirstGateM + g * ref.gateLengthM) / cos;
			const r = Math.round((slant - s.rangeToFirstGateM) / s.gateLengthM);
			if (r < 0 || r >= s.numGates) continue;
			gates[g] = r;
			heights[g] = beamHeightM(slant, s.angleDeg, siteAltM);
		}
		for (let a = 0; a < numRays; a++) {
			if (rays[a] < 0) continue;
			for (let g = 0; g < numGates; g++) {
				if (gates[g] < 0) continue;
				const dst = a * numGates + g;
				const lowest = prevZ[dst] < 0;
				const from = Math.max(lowest ? siteAltM : prevH[dst], opts.bottomM);
				if (from >= opts.topM) continue;
				const src = rays[a] * s.numGates + gates[g];
				const z = s.cells.flags[src] === CELL_FLAG_OK ? Math.pow(10, s.cells.values[src] / 10) : 0;
				const layerZ = lowest ? z : (z + prevZ[dst]) / 2;
				const to = Math.min(heights[g], opts.topM);
				if (layerZ > 0 && to > from) {
					sum[dst] += Math.pow(Math.min(layerZ, maxZ), c2) * ((to - from) / 1000);
				}
				prevZ[dst] = z;
				prevH[dst] = heights[g];
			}
		}
	}

	const cells = createCells(numRays, numGates);
	const noData = cellFlagCode('no-data');
	for (let i = 0; i < size; i++) {
		if (sum[i] > 0) {
			cells.values[i] = c1 * sum[i];
			cells.flags[i] = CELL_FLAG_OK;
		} else {
			cells.flags[i] = noData;
		}
	}
	return { scan: finalizeGroundScan(dims, cells), unit: 'kg/m²', skipped };
}
