import { describe, it, expect } from 'vitest';
import { barbSpec, barbGeometry } from './windBarbs';

describe('barbSpec (WMO: flag 50, barb 10, half 5, calm < 2.5 kt)', () => {
	it.each([
		[0, { calm: true, flags: 0, full: 0, half: 0 }],
		[2, { calm: true, flags: 0, full: 0, half: 0 }],
		[4, { calm: false, flags: 0, full: 0, half: 1 }],
		[5, { calm: false, flags: 0, full: 0, half: 1 }],
		[47, { calm: false, flags: 0, full: 4, half: 1 }],
		[50, { calm: false, flags: 1, full: 0, half: 0 }],
		[65, { calm: false, flags: 1, full: 1, half: 1 }]
	])('%i kt', (kts, expected) => {
		expect(barbSpec(kts)).toEqual(expected);
	});

	it('treats non-finite speeds as calm', () => {
		expect(barbSpec(NaN).calm).toBe(true);
	});
});

describe('barbGeometry', () => {
	it('has no staff for calm', () => {
		expect(barbGeometry(0).lines).toHaveLength(0);
	});
	it('draws staff + one feather per full/half barb, pennants separate', () => {
		const g = barbGeometry(65);
		expect(g.flags).toHaveLength(1);
		expect(g.lines).toHaveLength(1 + 1 + 1); // staff + full + half
	});
	it('offsets a lone half barb in from the tip', () => {
		const g = barbGeometry(5);
		const [, y1] = g.lines[1];
		expect(y1).toBeGreaterThan(g.lines[0][3]); // staff tip is more negative than the feather
	});
});
