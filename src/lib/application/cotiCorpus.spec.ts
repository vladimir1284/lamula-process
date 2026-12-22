import { expect, it } from 'vitest';
import { corpus, quotas } from '../../../scripts/cotiCorpus';
import { retrieve, demonstrate } from '../../../scripts/cotiSearch';
import { infer } from '../../../scripts/cotiServer';
import { containsLocation, parseBlock, parseDecision, parseRepair } from './cotiModel';
import { validBatch } from './cotiTools';

it('reserva el 20 % de cada categoría y valida las mil decisiones', () => {
	expect(corpus).toHaveLength(1000);
	expect(new Set(corpus.map((s) => s.id)).size).toBe(1000);
	expect(new Set(corpus.map((s) => JSON.stringify(s.input))).size).toBe(1000);
	const promptMessages = new Set(
		corpus.filter((r) => r.split === 'prompt').map((r) => r.input.message)
	);
	for (const [category, total] of Object.entries(quotas)) {
		const group = corpus.filter((r) => r.category === category);
		expect(group).toHaveLength(total);
		expect(group.filter((r) => r.split === 'test')).toHaveLength(total / 5);
	}
	for (const row of corpus) {
		const {
			entrada: { message, pendingDate, block },
			salida
		} = demonstrate(row);
		if (row.split === 'test') expect(promptMessages.has(message)).toBe(false);
		expect(message.trim().length).toBeGreaterThan(0);
		expect(containsLocation(message), row.id).toBe(false);
		if (pendingDate) expect(validBatch({ date: pendingDate, from: '00:00' })).toBe(true);
		expect(block ? parseRepair(salida, parseBlock(block)) : parseDecision(salida)).toEqual(
			row.expected
		);
	}
});
it('elige seis ejemplos sin mezclar reparaciones, votos ni casos reservados', () => {
	for (const { input } of corpus.filter((r) => r.split === 'test')) {
		const found = retrieve(input.message, input.pendingDate, input.block);
		expect(found).toHaveLength(6);
		expect(found.every((r) => r.split === 'prompt' && !!r.input.block === !!input.block)).toBe(
			true
		);
	}
	expect(retrieve('Mostrame la lista', '')[0].expected.kind).toBe('list');
	expect(retrieve('Bajá otras 12', '')[0].expected.kind).toBe('next');
	expect(retrieve('desde las 14:00', '')[0].expected.kind).toBe('answer');
	expect(retrieve('desde las 14:00', '2024-01-01')[0].expected.kind).toBe('load');
});
it('envía los ejemplos seleccionados sin adjuntar el corpus al proveedor', async () => {
	const input = { message: 'Dame el listado de observaciones', pendingDate: '' };
	const selected = retrieve(input.message, '').map(demonstrate);
	await infer(input, 'fake', async (_, options) => {
		const { messages } = JSON.parse(String(options?.body));
		expect(messages).toHaveLength(2);
		expect(messages[0].content.endsWith(JSON.stringify(selected))).toBe(true);
		expect(JSON.parse(messages[1].content)).toEqual(input);
		return Response.json({
			choices: [
				{
					finish_reason: 'stop',
					message: { content: JSON.stringify({ kind: 'list', from: '', date: '', text: '' }) }
				}
			]
		});
	});
});

it('evita sugerir solo descargas cuando no reconoce ninguna palabra', () => {
	const fallback = retrieve('xyz', '');
	expect(new Set(fallback.map((r) => r.category)).size).toBe(6);
});
