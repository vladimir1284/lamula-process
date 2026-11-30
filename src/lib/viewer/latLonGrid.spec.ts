import { describe, it, expect } from 'vitest';
import { toLonLat } from 'ol/proj';
import type LineString from 'ol/geom/LineString';
import { adaptiveStepDeg, latLonGridFeatures } from './latLonGrid';

describe('adaptiveStepDeg', () => {
	it('keeps the preferred step when the line count is readable', () => {
		expect(adaptiveStepDeg(1, 8)).toBe(1);
		expect(adaptiveStepDeg(0.5, 4)).toBe(0.5);
	});

	it('coarsens along 1-2-5 when zoomed out', () => {
		// 1 deg over 100 deg = 100 lines; 2 -> 50, 5 -> 20, 10 -> 10
		expect(adaptiveStepDeg(1, 100)).toBe(10);
		expect(adaptiveStepDeg(1, 30)).toBe(5);
	});

	it('refines along 1-2-5 when zoomed in so the grid never vanishes', () => {
		// 1 deg over 0.5 deg would draw at most one line; refine to 0.1 -> 5 lines
		expect(adaptiveStepDeg(1, 0.5)).toBeCloseTo(0.1, 10);
		expect(adaptiveStepDeg(1, 2)).toBeCloseTo(0.5, 10);
	});

	it('never returns a non-positive or tiny step', () => {
		expect(adaptiveStepDeg(0, 10)).toBeGreaterThan(0);
		expect(adaptiveStepDeg(-3, 10)).toBeGreaterThan(0);
		expect(adaptiveStepDeg(1, 0)).toBe(1);
	});
});

describe('latLonGridFeatures', () => {
	const bounds = { minLon: -80.3, maxLon: -77.6, minLat: 21.2, maxLat: 23.4 };

	it('draws lines on exact multiples of the step inside the bounds', () => {
		const feats = latLonGridFeatures({
			bounds,
			stepLatDeg: 1,
			stepLonDeg: 1,
			labels: false
		});
		// parallels 22, 23; meridians -80, -79, -78
		expect(feats).toHaveLength(5);
		const texts = latLonGridFeatures({ bounds, stepLatDeg: 1, stepLonDeg: 1 })
			.filter((f) => f.get('kind') === 'grid-label')
			.map((f) => f.get('text'))
			.sort();
		expect(texts).toEqual(['-78°', '-79°', '-80°', '22°', '23°']);
	});

	it('spans the whole visible box, not a fixed radar extent', () => {
		const [line] = latLonGridFeatures({ bounds, stepLatDeg: 1, stepLonDeg: 1, labels: false });
		const coords = (line.getGeometry() as LineString).getCoordinates();
		const [lon0] = toLonLat(coords[0]);
		const [lon1] = toLonLat(coords[1]);
		expect(lon0).toBeCloseTo(bounds.minLon, 6);
		expect(lon1).toBeCloseTo(bounds.maxLon, 6);
	});

	it('prints as many decimals as the step needs', () => {
		const texts = latLonGridFeatures({
			bounds: { minLon: -80, maxLon: -79.4, minLat: 21, maxLat: 21.4 },
			stepLatDeg: 0.25,
			stepLonDeg: 0.5
		})
			.filter((f) => f.get('kind') === 'grid-label')
			.map((f) => f.get('text'));
		expect(texts).toContain('21.25°');
		expect(texts).toContain('-80.0°');
	});
});
