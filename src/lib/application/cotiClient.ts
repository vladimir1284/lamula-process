import type { PpiBlock } from './cotiModel';
export class ModelRateLimit extends Error {}

const label = (import.meta.env.DEV || import.meta.env.COTI_PREVIEW) && import.meta.env.COTI_MODEL;
export const devModel = label
	? {
			label,
			async ask(
				message: string,
				pendingDate: string,
				report?: (id: string) => void,
				block?: PpiBlock
			) {
				const response = await fetch('/api/coti', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ message, pendingDate, block }),
					signal: AbortSignal.timeout(35000)
				});
				if (response.status === 429) throw new ModelRateLimit();
				if (!response.ok) throw Error('unavailable');
				const id = response.headers.get('X-Coti-Model');
				if (id) report?.(id);
				return response.json();
			}
		}
	: undefined;
