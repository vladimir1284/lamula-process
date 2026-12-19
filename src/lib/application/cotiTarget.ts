import type { Observation } from '../domain/types';

export const positions = ['first', 'second', 'last', 'active', 'forward', 'back'] as const;
export type Position = (typeof positions)[number];
export type Ppi = { kind: 'ppi'; target?: Position; product?: 'dBZ' | 'V'; elevation?: number };

export function validPpi(data: Record<string, unknown>): data is Record<string, unknown> & Ppi {
	return (
		data.kind === 'ppi' &&
		Object.keys(data).every((k) => ['kind', 'target', 'product', 'elevation'].includes(k)) &&
		(!Object.hasOwn(data, 'product') || data.product === 'dBZ' || data.product === 'V') &&
		(!Object.hasOwn(data, 'elevation') || Number.isFinite(data.elevation)) &&
		(!Object.hasOwn(data, 'target') || positions.some((p) => p === data.target))
	);
}

// Keep ordinal positions without retaining the scan arrays of closed observations.
export function batchSlot(obs: Observation) {
	return { timestamp: obs.timestamp, ref: new WeakRef(obs) };
}
export type BatchSlot = ReturnType<typeof batchSlot>;

export function resolveTarget(
	open: Observation[],
	batch: BatchSlot[],
	activeId: string | null,
	position?: Position
) {
	const active = open.find((o) => o.id === activeId);
	const where = position ?? (batch.length ? 'first' : 'active');
	const relative = where === 'forward' || where === 'back';
	const useBatch =
		batch.length > 0 && !(relative && active && !batch.some((slot) => slot.ref.deref() === active));
	const ordered = (useBatch ? [...batch] : open.map(batchSlot)).sort(
		(a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)
	);
	const resident = new Set(open);
	const candidates = ordered.map((slot) => {
		const obs = slot.ref.deref();
		return obs && resident.has(obs) ? obs : undefined;
	});
	const count = candidates.filter(Boolean).length;
	if (where === 'active') return { obs: active, count, closed: false };
	const current = active ? candidates.indexOf(active) : -1;
	const indices = {
		first: 0,
		second: 1,
		last: ordered.length - 1,
		forward: current < 0 ? -1 : current + 1,
		back: current - 1
	};
	const index = indices[where];
	const obs = candidates[index];
	return { obs, count, closed: !!ordered[index] && !obs };
}
