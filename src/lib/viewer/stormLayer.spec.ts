import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLevel3 } from '$lib/parsers/nexrad-l3/level3';
import { parseMesocyclones, parseStormCells } from '$lib/parsers/nexrad-l3/storms';
import { siteCenter3857, mercatorScaleAtLat } from '$lib/geo';
import { hoverLines, stormFeatures } from './stormLayer';

const read = (n: string) =>
	new Uint8Array(readFileSync('test-fixtures/observations/nexrad-l3/' + n));

describe('stormFeatures', () => {
	it('places a cell at radar-centric km with the radar image convention', async () => {
		const cells = parseStormCells(await parseLevel3(read('ICT_NST_2026_07_10_05_07_19')));
		const feats = stormFeatures({ cells: [cells[0]], mesos: [] }, -97.443, 37.654);
		const pt = feats.find((f) => f.get('role') === 'cell')!;
		const [cx, cy] = siteCenter3857(-97.443, 37.654);
		const k = 1000 * mercatorScaleAtLat(37.654);
		const [x, y] = (pt.getGeometry() as unknown as { getCoordinates(): number[] }).getCoordinates();
		expect(x).toBeCloseTo(cx + cells[0].xKm * k, 3);
		expect(y).toBeCloseTo(cy + cells[0].yKm * k, 3);
		expect(feats.filter((f) => f.get('role') === 'past')).toHaveLength(1);
		expect(feats.filter((f) => f.get('role') === 'forecast')).toHaveLength(1);
	});
	it('draws mesocyclones as circles and marks TVS', async () => {
		const mesos = parseMesocyclones(await parseLevel3(read('ICT_NMD_2026_07_10_05_07_19')));
		const feats = stormFeatures({ cells: [], mesos }, -97.443, 37.654);
		expect(feats).toHaveLength(mesos.length);
		expect(feats.filter((f) => f.get('role') === 'tvs')).toHaveLength(
			mesos.filter((m) => m.tvs).length
		);
	});
	it('hover rows omit attributes the product lacked', async () => {
		const cells = parseStormCells(await parseLevel3(read('ICT_NST_2026_07_10_05_07_19')));
		const missing = cells.find((c) => c.dbzMax === undefined)!;
		const labels = hoverLines({ kind: 'cell', cell: missing }).map(([l]) => l);
		expect(labels).not.toContain('dBZ max');
	});
});
