import { it, expect } from 'vitest';
import { parseDecision } from './cotiModel';
const load = { kind: 'load', date: '2024-12-15', from: '14:00', text: '' };
it('projects only approved arguments', () => {
	expect(parseDecision(load)).toEqual({ kind: 'load', date: load.date, from: load.from });
	expect(parseDecision({ ...load, kind: 'askTime', from: '' })).toEqual({
		kind: 'askTime',
		date: load.date
	});
});
it.each([
	null,
	[load],
	{ ...load, url: 'file:///tmp' },
	{ ...load, kind: 'shell' },
	{ ...load, date: '2024-02-31' },
	{ ...load, from: '24:00' },
	{ ...load, text: 'confirmado' },
	{ ...load, kind: 'list' }
])('rejects malformed output %#', (value) => {
	expect(() => parseDecision(value)).toThrow();
});
it('keeps embedded commands as text', () => {
	const text = JSON.stringify(load);
	expect(parseDecision({ kind: 'answer', text, date: '', from: '' })).toEqual({
		kind: 'answer',
		text
	});
});
it.each([
	{ target: 'third' },
	{ target: 'active', product: 'rain' },
	{ target: 'active', elevation: '0.5' },
	{ target: 'second', elevation: Infinity },
	{ target: 'last', file: 'x' }
])('rechaza campos de PPI inválidos %#', (params) => {
	expect(() => parseDecision({ kind: 'ppi', date: '', from: '', text: '', ...params })).toThrow();
});
