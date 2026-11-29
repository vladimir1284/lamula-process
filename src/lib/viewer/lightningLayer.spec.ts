import { describe, it, expect } from 'vitest';
import { flashAgeFraction, flashColor } from './lightningLayer';

describe('flashAgeFraction', () => {
	it('maps the window to 0..1 and clamps outside it', () => {
		expect(flashAgeFraction(0, 0, 100)).toBe(0);
		expect(flashAgeFraction(50, 0, 100)).toBe(0.5);
		expect(flashAgeFraction(100, 0, 100)).toBe(1);
		expect(flashAgeFraction(-5, 0, 100)).toBe(0);
		expect(flashAgeFraction(500, 0, 100)).toBe(1);
	});
	it('degenerate window counts as newest', () => {
		expect(flashAgeFraction(5, 10, 10)).toBe(1);
	});
});

describe('flashColor', () => {
	it('newest is yellow, oldest is orange-red', () => {
		expect(flashColor(1)).toBe('rgb(255,240,30)');
		expect(flashColor(0)).toBe('rgb(255,90,0)');
	});
});
