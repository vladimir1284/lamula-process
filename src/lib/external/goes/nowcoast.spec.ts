import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	clearSatelliteCache,
	findSatelliteFrame,
	insideCoverage,
	nearestFrame,
	parseTimeDimension
} from './nowcoast';

const T = (s: string) => Date.parse(s);
const xml = (dim: string) =>
	`<Layer><Name>goes_visible_imagery</Name><Dimension name="time" default="x" units="ISO8601">${dim}</Dimension></Layer>` +
	`<Layer><Name>goes_longwave_imagery</Name><Dimension name="time" units="ISO8601">2026-11-29T06:03:00.000Z,2026-11-29T06:08:00.000Z</Dimension></Layer>`;

describe('parseTimeDimension', () => {
	it('reads a comma list for the requested layer only', () => {
		expect(
			parseTimeDimension(xml('2026-11-29T06:03:00Z,2026-11-29T06:08:00Z'), 'goes_visible_imagery')
		).toEqual([T('2026-11-29T06:03:00Z'), T('2026-11-29T06:08:00Z')]);
	});
	it('expands start/end/PTnM ranges', () => {
		const t = parseTimeDimension(
			xml('2026-11-29T06:00:00Z/2026-11-29T06:15:00Z/PT5M'),
			'goes_visible_imagery'
		);
		expect(t).toHaveLength(4);
	});
	it('returns [] for an unknown layer', () => {
		expect(parseTimeDimension(xml('2026-11-29T06:03:00Z'), 'nope')).toEqual([]);
	});
});

describe('nearestFrame', () => {
	const frames = [T('2026-11-29T06:00:00Z'), T('2026-11-29T06:05:00Z')];
	it('picks the closest within the limit', () => {
		expect(nearestFrame(frames, T('2026-11-29T06:04:00Z'))).toBe(frames[1]);
	});
	it('returns null when the scan is older than the retention', () => {
		expect(nearestFrame(frames, T('2026-07-26T11:40:00Z'))).toBeNull();
	});
	it('returns null for an empty list', () => {
		expect(nearestFrame([], 0)).toBeNull();
	});
});

describe('insideCoverage', () => {
	it('covers Cuba and Florida, not Bogota', () => {
		expect(insideCoverage(-77.8, 21.4)).toBe(true);
		expect(insideCoverage(-80.4, 26.7)).toBe(true);
		expect(insideCoverage(-74.1, 4.7)).toBe(false);
	});
});

describe('findSatelliteFrame', () => {
	afterEach(() => {
		clearSatelliteCache();
		vi.unstubAllGlobals();
	});
	it('ok for a recent scan', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response(xml('2026-11-29T06:03:00Z,2026-11-29T06:08:00Z')))
		);
		const r = await findSatelliteFrame('vis', T('2026-11-29T06:06:00Z'));
		expect(r).toMatchObject({
			kind: 'ok',
			layer: 'goes_visible_imagery',
			timeIso: '2026-11-29T06:08:00.000Z'
		});
	});
	it('no-frame for an old scan', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response(xml('2026-11-29T06:03:00Z')))
		);
		expect(await findSatelliteFrame('vis', T('2026-07-26T11:40:00Z'))).toEqual({
			kind: 'none',
			reason: 'no-frame'
		});
	});
	it('unavailable on network failure, never throws', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => {
				throw new TypeError('offline');
			})
		);
		expect(await findSatelliteFrame('ir', T('2026-11-29T06:06:00Z'))).toEqual({
			kind: 'none',
			reason: 'unavailable'
		});
	});
});
