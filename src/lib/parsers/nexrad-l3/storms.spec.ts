import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLevel3 } from './level3';
import { parseMesocyclones, parseStormCells } from './storms';

const DIR = 'test-fixtures/observations/nexrad-l3/';
const read = (n: string) => new Uint8Array(readFileSync(DIR + n));

interface OracleRecord {
	cell_id: string;
	azimuth_deg: number;
	range_km: number;
	attrs: Record<string, unknown>;
}
interface OracleProduct {
	site: string;
	lat: number;
	lon: number;
	code: number;
	vol_time: string;
	records: OracleRecord[];
}
// MetPy-based reference decode (nexrad-l3-pipeline/ingest/phenomena/parse.py).
const oracle = JSON.parse(
	readFileSync('test-fixtures/reference/nexrad-l3/l3_phenomena_oracle.json', 'utf8')
) as Record<string, OracleProduct>;

const ICT_NST = 'ICT_NST_2026_07_10_05_07_19';
const ICT_NMD = 'ICT_NMD_2026_07_10_05_07_19';
const BYX_NST = 'BYX_NST_2026_07_26_11_39_48';
const BYX_NMD = 'BYX_NMD_2026_07_26_11_39_48';

describe('parseLevel3 header', () => {
	it('reads site, location and volume time', async () => {
		const p = await parseLevel3(read(ICT_NST));
		expect(p.siteId).toBe('ICT');
		expect(p.productCode).toBe(58);
		expect(p.latDeg).toBeCloseTo(37.654, 3);
		expect(p.lonDeg).toBeCloseTo(-97.443, 3);
		expect(new Date(p.volTimeMs).toISOString()).toBe('2026-07-10T05:07:19.000Z');
	});
	it('rejects garbage', async () => {
		await expect(parseLevel3(new Uint8Array(40))).rejects.toThrow();
	});
});

describe('NST storm cells vs oracle', () => {
	for (const name of [ICT_NST, BYX_NST]) {
		it(name, async () => {
			const cells = parseStormCells(await parseLevel3(read(name)));
			const ref = oracle[name].records;
			expect(cells.length).toBe(name === ICT_NST ? 38 : 9);
			expect(cells.map((c) => c.id)).toEqual(ref.map((r) => r.cell_id));
			cells.forEach((c, i) => {
				const a = ref[i].attrs as {
					movement_deg?: number;
					movement_kt?: number;
					new?: boolean;
					dbz_max?: number;
					dbz_max_height_kft?: number;
					past?: number[][];
					forecast?: number[][];
				};
				expect(c.azimuthDeg).toBeCloseTo(ref[i].azimuth_deg, 0);
				expect(c.rangeKm).toBeCloseTo(ref[i].range_km, 1);
				expect(c.movementDeg).toBe(a.movement_deg);
				expect(c.movementKt).toBe(a.movement_kt);
				expect(c.isNew).toBe(a.new);
				expect(c.dbzMax).toBe(a.dbz_max);
				expect(c.dbzMaxHeightKft).toBe(a.dbz_max_height_kft);
				expect(c.past).toEqual(a.past ?? []);
				expect(c.forecast).toEqual(a.forecast ?? []);
			});
		});
	}
	it('leaves dbzMax undefined instead of inventing it', async () => {
		const cells = parseStormCells(await parseLevel3(read(ICT_NST)));
		expect(cells.filter((c) => c.dbzMax === undefined)).toHaveLength(2);
	});
	it('does not read NMD as storm cells', async () => {
		expect(parseStormCells(await parseLevel3(read(ICT_NMD)))).toEqual([]);
	});
});

describe('NMD mesocyclones vs oracle', () => {
	it(ICT_NMD, async () => {
		const mesos = parseMesocyclones(await parseLevel3(read(ICT_NMD)));
		const ref = oracle[ICT_NMD].records;
		expect(mesos.map((m) => m.id)).toEqual(ref.map((r) => r.cell_id));
		expect(mesos.length).toBe(5);
		mesos.forEach((m, i) => {
			const a = ref[i].attrs as Record<string, number | string | boolean>;
			expect(m.radiusKm).toBe(a.radius_km);
			expect(m.strengthRank).toBe(a.strength_rank);
			expect(m.stormId).toBe(a.storm_id);
			expect(m.lowLevelRvKt).toBe(a.low_level_rv_kt);
			expect(m.baseKft).toBe(a.base_kft);
			expect(m.depthKft).toBe(a.depth_kft);
			expect(m.maxRvKt).toBe(a.max_rv_kt);
			expect(m.tvs).toBe(a.tvs);
			expect(m.msi).toBe(a.msi);
			expect(m.movementDeg).toBe(a.movement_deg);
			expect(m.azimuthDeg).toBeCloseTo(ref[i].azimuth_deg, 0);
		});
	});
	it('an empty NMD (no mesocyclones) parses to []', async () => {
		expect(parseMesocyclones(await parseLevel3(read(BYX_NMD)))).toEqual([]);
	});
});
