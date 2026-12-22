import { resolveCotiDate } from './cotiChat';
import { batchPolicy, type Batch } from './cotiTools';
import type { Proposal } from './cotiModel';

export function reviseBatch(
	message: string,
	batch: Batch | undefined,
	now = new Date()
): Proposal | undefined {
	if (!batch) return;
	const text = message
		.toLowerCase()
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.trim()
		.replace(/[.!]$/, '')
		.replace(/\s+/g, ' ');
	const day = /^(?:no,? )?(?:mejor |ahora )?(?:las )?de (hoy|ayer|anteayer)$/.exec(text);
	if (day) return { ...batch, kind: 'load', date: resolveCotiDate(day[1], now) };
	const count =
		/^(?:si,? (?:pero )?|mejor )?(?:solo|solamente) (?:carga |baja |descarga )?(\d{1,2})(?: observaciones)?$/.exec(
			text
		);
	if (count && +count[1] >= 1 && +count[1] <= batchPolicy.limit)
		return { ...batch, kind: 'load', limit: +count[1] };
}

// The v2 wire format keeps relative days until the application knows the radar clock.
import { parseDecision } from './cotiModel';
import { validBatch } from './cotiTools';
export function parseV2(raw: unknown, now = new Date()) {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('invalid');
	const value = raw as Record<string, unknown>;
	if (value.kind !== 'load') return parseDecision(raw);
	const { date, order, limit, from, text } = value;
	if (
		typeof date !== 'string' ||
		typeof limit !== 'number' ||
		text !== '' ||
		!Object.hasOwn(value, 'kind') ||
		Object.keys(value).length !== 6 ||
		(order !== 'latest' && order !== 'from') ||
		(order === 'latest' && from !== '')
	)
		throw Error('invalid');
	const day = date === 'today' ? 'hoy' : date === 'yesterday' ? 'ayer' : date;
	const batch = {
		date: resolveCotiDate(day, now),
		from: order === 'latest' ? '00:00' : from,
		limit,
		latest: order === 'latest'
	};
	if (!validBatch(batch)) throw Error('invalid');
	return { kind: 'load', ...batch } as const;
}
