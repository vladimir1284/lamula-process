import { expect, it } from 'vitest';
import { demonstrations, examples } from '../../../scripts/cotiExamples';
import { interpretCoti } from './cotiChat';
import { parseDecision } from './cotiModel';

it.each(demonstrations)(
	'interpreta $entrada.message con contexto "$entrada.pendingDate"',
	({ entrada, salida }) => {
		const expected = parseDecision(salida);
		expect(interpretCoti(entrada.message, entrada.pendingDate)).toEqual(
			expected.kind === 'answer' ? { kind: 'unknown' } : expected
		);
	}
);

it.each([
	'Coti, mostrame la siguiente observación',
	'Abrí el PPI de la siguiente',
	'Pasá a la siguiente por favor'
])('navega sin descargar con una variante fuera del prompt: %s', (message) => {
	expect(examples.some((e) => e.message === message)).toBe(false);
	expect(interpretCoti(message)).toEqual({ kind: 'ppi', target: 'forward' });
});
