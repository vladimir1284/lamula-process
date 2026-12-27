import { validPpi, type Ppi } from './cotiTarget';
import { validBatch, type Batch } from './cotiTools';

export const kinds = ['answer', 'askTime', 'reset', 'load', 'next', 'ppi', 'list'] as const;
export type Proposal = ({ kind: 'load' } & Batch) | { kind: 'next' | 'list' } | Ppi;
export function parseDecision(raw: unknown) {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('invalid');
	const data = raw as Record<string, unknown>;
	const { kind, date, from, text } = data;
	if (
		!Object.hasOwn(data, 'kind') ||
		(kind !== 'ppi' && Object.keys(data).length !== 4) ||
		typeof date !== 'string' ||
		typeof from !== 'string' ||
		typeof text !== 'string'
	)
		throw Error('invalid');
	if (kind === 'ppi' && !date && !from && !text) {
		const action = { ...data };
		delete action.date;
		delete action.from;
		delete action.text;
		if (validPpi(action) && action.target) return action;
		throw Error('invalid');
	}
	if (kind === 'answer' && !date && !from && text.trim() && text.length <= 800)
		return { kind, text } as const;
	if (text) throw Error('invalid');
	if (kind === 'load' && validBatch(data)) return { kind, date, from } as const;
	if (kind === 'askTime' && !from && validBatch({ date, from: '00:00' }))
		return { kind, date } as const;
	if (!date && !from && kind === 'reset') return { kind } as const;
	if (!date && !from && (kind === 'next' || kind === 'list')) return { kind } as const;
	throw Error('invalid');
}

// Keep obvious coordinate pairs and location fields out of the development endpoint.
export function containsLocation(message: string) {
	return /\b(?:lat(?:itud|itude)?|lon(?:gitud|gitude)?|lng|coordenadas?|coordinates?)\b|[-+]?\d+(?:[.,]\d+)?\s*°?\s*[NS]?\s*[,;]\s*[-+]?\d+(?:[.,]\d+)?(?!\d|°)|\d+\.\d+\s+[-+]?\d+\.\d+/iu.test(
		message.replace(/(\d),(\d+)(?=°| grados?)/gi, '$1.$2')
	);
}

export type PpiBlock = {
	reason: 'elevationUnavailable';
	requested: Ppi;
	available: number[];
};
export function parseBlock(raw: unknown): PpiBlock {
	if (!raw || typeof raw !== 'object') throw Error('block');
	const { reason, requested, available } = raw as Record<string, unknown>;
	if (
		Object.keys(raw).length !== 3 ||
		reason !== 'elevationUnavailable' ||
		!requested ||
		typeof requested !== 'object' ||
		!validPpi(requested as Record<string, unknown>) ||
		!Array.isArray(available) ||
		!available.length ||
		available.length > 32 ||
		!available.every(Number.isFinite)
	)
		throw Error('block');
	const action = requested as Ppi;
	if (!action.target || action.elevation === undefined || available.includes(action.elevation))
		throw Error('block');
	return { reason, requested: action, available };
}

export function parseRepair(raw: unknown, block: PpiBlock) {
	const decision = parseDecision(raw);
	if (decision.kind === 'answer') return decision;
	if (
		decision.kind !== 'ppi' ||
		decision.target !== block.requested.target ||
		(decision.product ?? 'dBZ') !== (block.requested.product ?? 'dBZ') ||
		decision.elevation === undefined ||
		!block.available.includes(decision.elevation)
	)
		throw Error('repair');
	return decision;
}
