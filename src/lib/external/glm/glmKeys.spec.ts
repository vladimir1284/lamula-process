import { describe, it, expect } from 'vitest';
import {
	satellitesForTime,
	hourPrefixes,
	glmKeyStartMs,
	keysInWindow,
	GOES19_OPERATIONAL_UTC_MS
} from './glmKeys';

describe('satellitesForTime', () => {
	it('uses GOES-16 before the 2025-04-07 handover and GOES-19 after', () => {
		expect(satellitesForTime(Date.UTC(2024, 7, 1))[0]).toBe('G16');
		expect(satellitesForTime(GOES19_OPERATIONAL_UTC_MS - 1)[0]).toBe('G16');
		expect(satellitesForTime(GOES19_OPERATIONAL_UTC_MS)[0]).toBe('G19');
		expect(satellitesForTime(Date.UTC(2026, 3, 10))).toEqual(['G19', 'G16']);
	});
});

describe('hourPrefixes', () => {
	it('builds year/day-of-year/hour prefixes and crosses the hour boundary', () => {
		const p = hourPrefixes(Date.UTC(2026, 3, 10, 11, 58), Date.UTC(2026, 3, 10, 12, 3));
		expect(p).toEqual(['GLM-L2-LCFA/2026/100/11/', 'GLM-L2-LCFA/2026/100/12/']);
	});
	it('handles a leap-year day number', () => {
		expect(hourPrefixes(Date.UTC(2024, 11, 31, 0, 0), Date.UTC(2024, 11, 31, 0, 1))).toEqual([
			'GLM-L2-LCFA/2024/366/00/'
		]);
	});
});

describe('glmKeyStartMs / keysInWindow', () => {
	const k = (hhmmss: string) =>
		`GLM-L2-LCFA/2026/100/12/OR_GLM-L2-LCFA_G19_s2026100${hhmmss}0_e2026100120200_c1.nc`;
	it('parses the start time', () => {
		expect(glmKeyStartMs(k('120020'))).toBe(Date.UTC(2026, 3, 10, 12, 0, 20));
		expect(glmKeyStartMs('nope')).toBeNull();
	});
	it('keeps files overlapping the window', () => {
		const keys = [k('120000'), k('120020'), k('120040'), k('120100')];
		const got = keysInWindow(
			keys,
			Date.UTC(2026, 3, 10, 12, 0, 25),
			Date.UTC(2026, 3, 10, 12, 0, 45)
		);
		expect(got).toEqual([k('120020'), k('120040')]);
	});
});
