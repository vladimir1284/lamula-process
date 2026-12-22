import { expect, it, vi } from 'vitest';
import { planNexradBatch } from './nexradBatch';

const request = {
	site: 'KBYX',
	localDate: '2024-12-15',
	timeZone: 'America/New_York',
	from: '14:00',
	limit: 12
};
function scan(key: string) {
	return { key, timestamp: new Date(key), sizeBytes: 100 };
}

it('selects the first 12 from 2 pm in Key West and continues across UTC midnight', async () => {
	const first = Array.from({ length: 12 }, (_, i) =>
		scan(new Date(Date.UTC(2024, 11, 15, 19, i * 5)).toISOString())
	);
	const last = scan('2024-12-16T04:59:59Z');
	const list = vi.fn(async (_site: string, { day }: { day: number }) =>
		day === 15
			? [...first].reverse().concat(first[0], scan('2024-12-15T18:59:59Z'))
			: [scan('2024-12-16T05:00:00Z'), last]
	);
	const batch = await planNexradBatch(request, new Set(), list);
	expect(list.mock.calls.map(([, d]) => d.day)).toEqual([15, 16]);
	expect(batch).toEqual({ available: 13, scans: first });
	const used = new Set(batch.scans.map((s) => s.key));
	expect(await planNexradBatch(request, used, list)).toEqual({ available: 1, scans: [last] });
});

it('uses daylight time in summer', async () => {
	const start = scan('2024-07-15T18:00:00Z');
	const result = await planNexradBatch(
		{ ...request, localDate: '2024-07-15' },
		new Set(),
		async () => [start]
	);
	expect(result.scans).toEqual([start]);
});

it('rejects impossible dates before querying the archive', async () => {
	const list = vi.fn(async () => []);
	await expect(
		planNexradBatch({ ...request, localDate: '2024-02-30' }, new Set(), list)
	).rejects.toThrow(RangeError);
	expect(list).not.toHaveBeenCalled();
});

it('selects the newest scans in chronological order and pages back without duplicates', async () => {
	const items = [19, 20, 21].map((hour) => scan('2024-12-15T' + hour + ':00:00Z'));
	const query = { ...request, latest: true, limit: 2 };
	const list = async () => [...items].reverse();
	const first = await planNexradBatch(query, new Set(), list);
	expect(first.scans).toEqual(items.slice(1));
	const used = new Set(first.scans.map((item) => item.key));
	expect((await planNexradBatch(query, used, list)).scans).toEqual([items[0]]);
});
