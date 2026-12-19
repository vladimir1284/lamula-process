export class ModelRateLimit extends Error {}

const label = import.meta.env.DEV && import.meta.env.COTI_MODEL;
export const devModel = label
	? {
			label,
			async ask(message: string, pendingDate: string) {
				const response = await fetch('/api/coti', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ message, pendingDate }),
					signal: AbortSignal.timeout(35000)
				});
				if (response.status === 429) throw new ModelRateLimit();
				if (!response.ok) throw Error('unavailable');
				return response.json();
			}
		}
	: undefined;
