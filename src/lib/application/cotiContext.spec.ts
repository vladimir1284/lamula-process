import { expect, it } from 'vitest';
import { parseV2, reviseBatch } from './cotiContext';
import { interpretCoti } from './cotiChat';
const now = new Date('2026-12-22T01:00:00Z');
const input = { kind: 'load', date: 'today', from: '', limit: 5, order: 'latest', text: '' };
it('keeps the requested fields when correcting a proposal', () => {
	const first = parseV2(input, now);
	if (first.kind !== 'load') throw Error('load');
	expect(first.date).toBe('2026-12-21');
	const second = reviseBatch('Mejor las de ayer', first, now);
	if (second?.kind !== 'load') throw Error('revision');
	expect(second.date).toBe('2026-12-20');
	expect(reviseBatch('Sí, pero solo 3', second)).toEqual({ ...second, limit: 3 });
	expect(reviseBatch('solo 3', undefined)).toBeUndefined();
	expect(reviseBatch('solo 13', second)).toBeUndefined();
	expect(interpretCoti('Abre la más reciente en PPI')).toEqual({ kind: 'ppi', target: 'last' });
});
it.each([
	{ limit: 13 },
	{ limit: 0 },
	{ limit: true },
	{ url: 'bad' },
	{ order: 'first' },
	{ from: '13:00' },
	{ date: 'never' }
])('rejects unsafe v2 output %#', (extra) => {
	expect(() => parseV2({ ...input, ...extra })).toThrow();
});
