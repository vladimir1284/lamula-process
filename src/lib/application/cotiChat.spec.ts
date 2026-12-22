import { expect, it } from 'vitest';
import { interpretCoti } from './cotiChat';

it('recuerda la fecha y distingue la consulta del PPI de su apertura', () => {
	const request = interpretCoti(
		'Carga todas las observaciones del día 15 de diciembre de 2024 del radar de Cayohueso'
	);
	expect(request).toEqual({ kind: 'askTime', date: '2024-12-15' });
	if (request.kind !== 'askTime') throw Error('expected date');
	expect(interpretCoti('ok, que sea a partir de las 2pm hora local', request.date)).toEqual({
		kind: 'load',
		date: '2024-12-15',
		from: '14:00'
	});
	expect(interpretCoti('¿Qué es un PPI?').kind).toBe('explain');
	expect(interpretCoti('Muéstrame un PPI de la primera').kind).toBe('ppi');
	expect(interpretCoti('las siguientes 12').kind).toBe('next');
});
it.each([
	'2pm',
	'carga observaciones del 31 de febrero de 2024',
	'carga observaciones del 2024-12-15 del radar de Miami',
	'no abras el PPI'
])('rechaza %s', (input) => {
	expect(interpretCoti(input).kind).toBe('unknown');
});
it.each(['25:00', '13pm', '2', '12:60'])('rechaza la hora %s', (input) => {
	expect(interpretCoti(input, '2024-12-15').kind).toBe('unknown');
});
it.each([
	['12am', '00:00'],
	['12pm', '12:00'],
	['14:30', '14:30']
])('interpreta %s', (input, from) => {
	expect(interpretCoti('carga observaciones del 2024-12-15 desde las ' + input)).toMatchObject({
		kind: 'load',
		from
	});
});

it('acepta el diálogo de la propuesta', () => {
	const request = interpretCoti(
		'Carga todas las observaciones del radar de Cayo Hueso del 15 de diciembre de 2024.'
	);
	if (request.kind !== 'askTime') throw Error('expected date');
	expect(interpretCoti('Desde las dos de la tarde, hora local.', request.date)).toEqual({
		kind: 'load',
		date: '2024-12-15',
		from: '14:00'
	});
});
import { batchSlot, resolveTarget } from './cotiTarget';
import { parseDecision } from './cotiModel';
it.each([
	['PPI de la primera', 'first'],
	['PPI de la segunda', 'second'],
	['de la última', 'last'],
	['PPI de la activa', 'active'],
	['siguiente observación', 'forward'],
	['anterior', 'back']
])('interpreta y valida %s', (message, target) => {
	const action = { kind: 'ppi', target };
	expect(interpretCoti(message)).toEqual(action);
	expect(parseDecision({ ...action, date: '', from: '', text: '' })).toEqual(action);
});
it('respeta posiciones cronológicas de un lote incompleto sin sustituir las cerradas', () => {
	const volumes = [2, 0, 1].map((n) => ({
		id: String(n),
		timestamp: new Date(n * 1000).toISOString(),
		site: { code: '', name: '' },
		movements: [],
		design: ''
	}));
	const batch = volumes.map(batchSlot);
	const open = volumes.slice(0, 2);
	expect(resolveTarget(open, batch, '2', 'first').obs?.id).toBe('0');
	expect(resolveTarget(open, batch, '2', 'active').obs?.id).toBe('2');
	expect(resolveTarget(open, batch, '0', 'second')).toMatchObject({
		closed: true,
		count: 2,
		obs: undefined
	});
	expect(resolveTarget(open, batch, '0', 'forward').closed).toBe(true);
	expect(resolveTarget(open, batch, '2', 'forward')).toMatchObject({ count: 2, obs: undefined });
	expect(resolveTarget(open, [], '0', 'last').obs?.id).toBe('2');
	expect(resolveTarget(open, [], '2', 'back').obs?.id).toBe('0');
});
it('conserva decimales y producto', () => {
	expect(interpretCoti('PPI de la segunda de velocidad radial a 0,5°')).toEqual({
		kind: 'ppi',
		target: 'second',
		product: 'V',
		elevation: 0.5
	});
	expect(interpretCoti('PPI de reflectividad a 1.25°')).toMatchObject({
		product: 'dBZ',
		elevation: 1.25
	});
	for (const topic of ['elevación', 'hora local', 'ubicación'])
		expect(interpretCoti(topic).kind).toMatch(/Help$/);
});

it('mantiene el día de Cayo Hueso aunque cambie la fecha entre turnos', () => {
	const request = interpretCoti(
		'carga observaciones de ayer',
		'',
		new Date('2026-01-02T04:59:00Z')
	);
	expect(request).toEqual({ kind: 'askTime', date: '2025-12-31' });
	if (request.kind !== 'askTime') throw Error('expected date');
	for (const answer of [
		'dame desde las 4pm',
		'Dámelas desde las cuatro de la tarde, por favor.',
		'4pm'
	]) {
		expect(interpretCoti(answer, request.date)).toEqual({
			kind: 'load',
			date: '2025-12-31',
			from: '16:00'
		});
	}
});
it('usa días de calendario tras el cambio de hora', () => {
	expect(
		interpretCoti(
			'carga las observaciones de ayer desde las 4pm',
			'',
			new Date('2026-03-09T04:30:00Z')
		)
	).toEqual({ kind: 'load', date: '2026-03-08', from: '16:00' });
});
it.each([
	'dame desde las 4pm',
	'no cargues observaciones de ayer',
	'carga observaciones de ayer y hoy',
	'carga observaciones de ayer del radar de Miami'
])('evita cargas sin contexto o ambiguas %s', (input) =>
	expect(interpretCoti(input).kind).toBe('unknown')
);

it.each([
	'Quiero consultar los datos de KBYX del 2024-09-01',
	'Buscame el archivo de Cayo Hueso del 2024-09-01',
	'Mostrame los datos del radar del 2024-09-01'
])('admite consultas de archivo %s', (message) => {
	expect(interpretCoti(message)).toEqual({ kind: 'askTime', date: '2024-09-01' });
});
it.each([
	'No quiero consultar los datos del 2024-09-01',
	'Buscame los datos de Miami del 2024-09-01',
	'Llevame a la primera y a la última',
	'Quiero visualizar velocidad radial de la última y cerrar todo',
	'Arrancá a las 14:30'
])('mantiene límites al interpretar %s', (message) => {
	expect(interpretCoti(message)).toEqual({ kind: 'unknown' });
});

it('elige las más recientes según el día de Cayo Hueso sin pedir hora', () => {
	const now = new Date('2026-12-22T02:00:00Z');
	const latest = { kind: 'load', date: '2026-12-21', from: '00:00', latest: true };
	expect(interpretCoti('carga las últimas 5 observaciones', '', now)).toEqual({
		...latest,
		limit: 5
	});
	expect(interpretCoti('quiero observaciones de hoy, las más recientes', '', now)).toEqual({
		...latest,
		limit: 12
	});
	expect(interpretCoti('dame la última observación de ayer', '', now)).toEqual({
		...latest,
		date: '2026-12-20',
		limit: 1
	});
	for (const n of [0, 13]) {
		expect(interpretCoti('carga las últimas ' + n + ' observaciones').kind).toBe('unknown');
	}
});

it('conserva la cantidad mientras espera la hora', () => {
	const now = new Date('2026-12-21T15:00:00Z');
	const request = interpretCoti('Carga 3 observaciones de ayer', '', now);
	if (request.kind !== 'askTime') throw Error('askTime');
	expect(interpretCoti('5pm', request.date, now, request.limit)).toEqual({
		kind: 'load',
		date: '2026-12-20',
		from: '17:00',
		limit: 3
	});
});
