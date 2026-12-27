import { beforeEach, expect, it, vi } from 'vitest';
import { importLayout, loadLayout } from './layoutStore';

const accumulate = (intervalMin: number) => ({
	id: 'a',
	type: 'accumulate',
	payload: { intervalMin, topKm: 3 }
});
const file = (version: number, intervalMin: number) =>
	JSON.stringify({
		version,
		focusedId: null,
		windows: [accumulate(intervalMin), { id: 'm', type: 'map', payload: { topKm: 5 } }]
	});

beforeEach(() => {
	const data = new Map<string, string>();
	vi.stubGlobal('localStorage', {
		getItem: (k: string) => data.get(k) ?? null,
		setItem: (k: string, v: string) => void data.set(k, v)
	});
});

it('moves the old default interval to automatic, once', async () => {
	const layout = await importLayout(file(1, 5));
	expect(layout.version).toBe(2);
	expect(layout.windows[0].payload).toEqual({ intervalMin: null, topKm: 3 });
	expect(layout.windows[1].payload).toEqual({ topKm: 5, vilMaxDbz: 56 });
	expect(await loadLayout()).toEqual(layout);
});

it('keeps intervals the user chose', async () => {
	expect((await importLayout(file(1, 10))).windows[0].payload).toMatchObject({ intervalMin: 10 });
	expect((await importLayout(file(2, 5))).windows[0].payload).toMatchObject({ intervalMin: 5 });
});

it('keeps a VIL hail cap the user removed or changed', async () => {
	const vil = (vilMaxDbz: number | null) =>
		JSON.stringify({
			version: 2,
			focusedId: null,
			windows: [{ id: 'm', type: 'map', payload: { vilMaxDbz } }]
		});
	expect((await importLayout(vil(null))).windows[0].payload).toEqual({ vilMaxDbz: null });
	expect((await importLayout(vil(53))).windows[0].payload).toEqual({ vilMaxDbz: 53 });
});
