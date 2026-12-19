import { readFileSync } from 'node:fs';
import { it, expect, vi } from 'vitest';
import { createActor } from 'xstate';
import { observationMachine } from '../pipeline/observationMachine';
import { loadBatch, lowestReflectivity, selectPpi } from './loadBatch';

vi.mock('$lib/platform', () => ({ addRecentFile: async () => ({ recentFiles: [] }) }));

const fileName = 'KBYX20260726_113948_V06';
const scan = { key: 'KBYX/' + fileName, timestamp: new Date('2026-07-26T11:39:48Z'), sizeBytes: 0 };
it('parses Key West through Process, reuses the loaded volume and selects its lowest dBZ PPI', async () => {
	const actor = createActor(observationMachine).start();
	const download = vi.fn(async () => ({
		fileName,
		bytes: new Uint8Array(readFileSync('test-fixtures/observations/nexrad-l2/' + fileName))
	}));
	const loaded = vi.fn();
	await loadBatch(actor, [scan, scan], new AbortController().signal, loaded, download);
	const obs = actor.getSnapshot().context.observations[0].observation;
	expect(download).toHaveBeenCalledTimes(1);
	expect(loaded).toHaveBeenCalledWith(scan.key, obs.id);
	const { available, pick } = selectPpi(obs, { kind: 'ppi', product: 'V' });
	expect(pick?.angleDeg).toBe(Math.min(...available.V));
	expect(selectPpi(obs, { kind: 'ppi', product: 'V', elevation: pick!.angleDeg }).pick).toEqual(
		pick
	);
	expect(selectPpi(obs, { kind: 'ppi', product: 'V', elevation: 100 }).pick).toBeUndefined();
	const angles = obs.movements.flatMap((m) =>
		m.channels.filter((c) => c.moment === 'dBZ').flatMap((c) => c.scans.map((s) => s.angleDeg))
	);
	expect(lowestReflectivity(obs)).toMatchObject({
		observationId: obs.id,
		angleDeg: Math.min(...angles)
	});
	actor.stop();
}, 30000);

it('does not submit a cancelled download or start the next one', async () => {
	const actor = createActor(observationMachine).start();
	const task = new AbortController();
	const download = vi.fn(async () => {
		task.abort();
		return { fileName, bytes: new Uint8Array() };
	});
	await loadBatch(actor, [scan, scan], task.signal, vi.fn(), download);
	expect(download).toHaveBeenCalledTimes(1);
	expect(actor.getSnapshot().value).toBe('idle');
	actor.stop();
});

it('stops on a parser failure without counting the failed volume', async () => {
	const actor = createActor(observationMachine).start();
	const loaded = vi.fn();
	const download = vi.fn(async () => ({ fileName, bytes: new Uint8Array() }));
	await expect(
		loadBatch(actor, [scan, scan], new AbortController().signal, loaded, download)
	).rejects.toThrow();
	expect(loaded).not.toHaveBeenCalled();
	expect(download).toHaveBeenCalledTimes(1);
	actor.stop();
});
