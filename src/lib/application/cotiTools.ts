import { validPpi, type Ppi } from './cotiTarget';
import type { Observation } from '../domain/types';
export const batchPolicy = { site: 'KBYX', timeZone: 'America/New_York', limit: 12 } as const;
export type Batch = { date: string; from: string; limit?: number; latest?: boolean };
type Result = 'ok' | 'empty' | 'cancelled' | 'failed';
type Tool = 'load' | 'next' | 'list' | 'ppi';
export type Trace = {
	id: number;
	tool: Tool | 'unknown';
	status: Result | 'location' | 'invalid' | 'busy' | 'missing' | 'running';
	ms: number;
};
interface Actions {
	previous: () => Batch | undefined;
	canOpen: () => boolean;
	canList?: () => boolean;
	load: (batch: Batch, continuing: boolean) => Promise<Result>;
	list: () => void;
	ppi: (action: Ppi, pinned?: Observation) => boolean | 'location';
}

export function validBatch(
	value: Record<string, unknown>
): value is Record<string, unknown> & Batch {
	const { date, from } = value;
	return (
		(value.limit === undefined ||
			(typeof value.limit === 'number' &&
				Number.isInteger(value.limit) &&
				value.limit >= 1 &&
				value.limit <= batchPolicy.limit)) &&
		(value.latest === undefined || typeof value.latest === 'boolean') &&
		typeof date === 'string' &&
		/^\d{4}-\d\d-\d\d$/.test(date) &&
		Number.isFinite(Date.parse(date)) &&
		new Date(date).toISOString().startsWith(date) &&
		typeof from === 'string' &&
		/^([01]\d|2[0-3]):[0-5]\d$/.test(from)
	);
}

// Accept only a single JSON action. Tool arguments never select an endpoint or a file.
export function createCotiTools(actions: Actions, publish: (events: Trace[]) => void) {
	let events: Trace[] = [];
	let sequence = 0;
	let busy = false;
	const registry = {
		load: (batch: Batch) => actions.load(batch, false),
		next: (batch: Batch) => actions.load(batch, true),
		list: () => {
			actions.list();
			return 'ok' as const;
		},
		ppi: (action: Ppi, pinned?: Observation) => {
			const outcome = actions.ppi(action, pinned);
			return outcome === 'location' ? outcome : outcome ? ('ok' as const) : ('failed' as const);
		}
	};
	async function execute(input: unknown, pinned?: Observation) {
		const start = performance.now();
		const value =
			input && typeof input === 'object' && Object.getPrototypeOf(input) === Object.prototype
				? (input as Record<string, unknown>)
				: {};
		const kind = value.kind;
		const tool: Trace['tool'] =
			typeof kind === 'string' && Object.hasOwn(registry, kind) ? (kind as Tool) : 'unknown';
		const id = ++sequence;
		function record(status: Trace['status']) {
			events = [
				{ id, tool, status, ms: Math.round(performance.now() - start) },
				...events.filter((e) => e.id !== id)
			].slice(0, 100);
			publish(events);
			return status;
		}
		if (
			tool === 'unknown' ||
			!Object.hasOwn(value, 'kind') ||
			(tool === 'ppi'
				? !validPpi(value)
				: tool === 'load'
					? Object.keys(value).some((k) => !['kind', 'date', 'from', 'limit', 'latest'].includes(k))
					: Object.keys(value).length !== 1)
		)
			return record('invalid');
		if (busy) return record('busy');
		busy = true;
		try {
			if (tool === 'load' || tool === 'next') {
				const batch = tool === 'load' ? value : actions.previous();
				if (!batch) return record('missing');
				if (!validBatch(batch)) return record('invalid');
				record('running');
				return record(
					await registry[tool]({
						date: batch.date,
						from: batch.from,
						limit: batch.limit,
						latest: batch.latest
					})
				);
			}
			if (tool === 'list' && actions.canList?.() === false) return record('missing');
			if (tool === 'ppi' && !actions.canOpen()) return record('missing');
			return record(tool === 'ppi' ? registry.ppi(value as Ppi, pinned) : registry.list());
		} catch {
			return record('failed');
		} finally {
			busy = false;
		}
	}
	return {
		execute,
		clear() {
			events = [];
			publish(events);
		}
	};
}
