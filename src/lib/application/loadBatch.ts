import type { Ppi } from './cotiTarget';
import { waitFor, type ActorRefFrom } from 'xstate';
import { fetchVolumeScanBytes, type VolumeScan } from '../aws-explorer/nexradS3';
import type { observationMachine } from '../pipeline/observationMachine';
import type { Observation } from '../domain/types';
import { observationChannels } from '../pipeline/select';
import type { ScanPick } from '../viewer/windows/scanPick';

export type ObservationActor = ActorRefFrom<typeof observationMachine>;

export function selectPpi(obs: Observation, { product = 'dBZ', elevation }: Ppi) {
	const available = { dBZ: new Set<number>(), V: new Set<number>() };
	let pick: ScanPick | undefined;
	for (const { movement, channel } of observationChannels(obs)) {
		const moment = channel.moment;
		if (movement.kind !== 'PPI' || (moment !== 'dBZ' && moment !== 'V')) continue;
		for (const { angleDeg } of channel.scans) {
			if (!Number.isFinite(angleDeg)) continue;
			available[moment].add(angleDeg);
			if (moment !== product || (elevation !== undefined && elevation !== angleDeg)) continue;
			if (!pick || angleDeg < pick.angleDeg)
				pick = { observationId: obs.id, movementId: movement.id, channelId: channel.id, angleDeg };
		}
	}
	return { pick, available };
}
export function lowestReflectivity(obs: Observation) {
	return selectPpi(obs, { kind: 'ppi' }).pick;
}

// LOAD_REMOTE accepts one independent volume. Wait for the parser before sending the next.
// Cancellation interrupts downloads, but lets an already submitted parse finish.
export async function loadBatch(
	actor: ObservationActor,
	scans: VolumeScan[],
	signal: AbortSignal,
	onLoaded: (key: string, id: string) => void,
	download = fetchVolumeScanBytes
) {
	for (const { key } of scans) {
		if (signal.aborted) return;
		const fileName = key.split('/').pop();
		const existing = actor.getSnapshot().context.observations.find((e) => e.fileName === fileName);
		if (existing) {
			onLoaded(key, existing.observation.id);
			continue;
		}
		const picked = await download(key, signal);
		if (signal.aborted) return;
		const event = {
			type: 'LOAD_REMOTE',
			picked: { ...picked, source: 'aws', s3Key: key }
		} as const;
		if (!actor.getSnapshot().can(event)) throw new Error('Observation loader busy');
		actor.send(event);
		const result = await waitFor(actor, (s) => s.matches('ready') || s.matches('error'));
		if (!result.context.observation || result.matches('error'))
			throw new Error(result.context.error ?? key);
		onLoaded(key, result.context.observation.id);
	}
}
