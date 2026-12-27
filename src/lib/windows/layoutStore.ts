import { isTauri } from '@tauri-apps/api/core';
import { VIL_MAX_DBZ_DEFAULT } from '$lib/products/vil';
import type { AccumulateWindowPayload, MapWindowPayload, RadarWindow } from './windowTypes';

/**
 * Persisted window-desktop layout: which windows are open, where, and which one is focused.
 * Same web-only localStorage pattern as `platform/paletteStore.ts` -- see that file for the Tauri
 * caveat. Unlike the palette book / site data stores, import here is a full REPLACE, not a merge:
 * a layout is one coherent snapshot (positions/z-order/focus only make sense relative to each
 * other, and window ids are random per-session UUIDs with no cross-session identity to merge on).
 */

export const LAYOUT_VERSION = 2;

export interface WindowLayout {
	version: typeof LAYOUT_VERSION;
	windows: RadarWindow[];
	focusedId: string | null;
}

const STORAGE_KEY = 'lamula-process:window-layout';

function isWindowLayout(x: unknown): x is WindowLayout {
	return !!x && typeof x === 'object' && Array.isArray((x as WindowLayout).windows);
}

/** Map windows saved before the VIL hail cap existed get its default; a stored null is the user's
 * own "no cap". */
function withVilCap(layout: WindowLayout): WindowLayout {
	return {
		...layout,
		windows: layout.windows.map((w) =>
			w.type === 'map' && (w.payload as MapWindowPayload).vilMaxDbz === undefined
				? {
						...w,
						payload: { ...(w.payload as MapWindowPayload), vilMaxDbz: VIL_MAX_DBZ_DEFAULT }
					}
				: w
		)
	};
}

/** Version 1 stored the old fixed 5 min accumulation interval in every window, so there it means
 * "never changed": move it to automatic. From version 2 on, a 5 is the user's own choice. */
function migrate(saved: WindowLayout): WindowLayout {
	const layout = withVilCap(saved);
	if ((layout.version as number) >= LAYOUT_VERSION) return layout;
	return {
		...layout,
		version: LAYOUT_VERSION,
		windows: layout.windows.map((w) =>
			w.type === 'accumulate' && (w.payload as AccumulateWindowPayload).intervalMin === 5
				? { ...w, payload: { ...(w.payload as AccumulateWindowPayload), intervalMin: null } }
				: w
		)
	};
}

export async function loadLayout(): Promise<WindowLayout | null> {
	if (isTauri()) throw new Error('Tauri layout store not implemented yet');
	const raw = localStorage.getItem(STORAGE_KEY);
	if (!raw) return null;
	try {
		const parsed = JSON.parse(raw);
		return isWindowLayout(parsed) ? migrate(parsed) : null;
	} catch {
		return null;
	}
}

export async function saveLayout(layout: WindowLayout): Promise<void> {
	if (isTauri()) throw new Error('Tauri layout store not implemented yet');
	localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
}

export async function clearLayout(): Promise<void> {
	if (isTauri()) throw new Error('Tauri layout store not implemented yet');
	localStorage.removeItem(STORAGE_KEY);
}

/** Serialize a layout for a user-triggered download. */
export function exportLayout(layout: WindowLayout): string {
	return JSON.stringify(layout, null, 2);
}

/** Parse + persist an exported layout blob, replacing whatever was stored. Caller is responsible
 * for confirming with the user before applying it over a live desktop with windows open. */
export async function importLayout(json: string): Promise<WindowLayout> {
	const incoming = JSON.parse(json);
	if (!isWindowLayout(incoming)) throw new Error('invalid layout JSON');
	const layout = migrate(incoming);
	await saveLayout(layout);
	return layout;
}
