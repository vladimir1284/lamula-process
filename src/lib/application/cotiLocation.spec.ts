import { expect, it } from 'vitest';
import { cotiLocation } from './cotiLocation';

const site = { name: 'Cayo Hueso', code: 'KBYX' };
const saved = { lat: 0, lon: 0, altM: 0, updatedAt: '' };
it('offers the bundled catalog on first use', () => {
	expect(cotiLocation(site, {}).kind).toBe('catalog');
});
it('respects embedded coordinates and manual overrides including zero', () => {
	expect(cotiLocation({ ...site, lat: 22, lon: -80 }, { KBYX: saved }).kind).toBe('embedded');
	expect(cotiLocation(site, { KBYX: saved }).kind).toBe('saved');
});
it('opens the editor for unknown sites and invalid saved coordinates', () => {
	expect(cotiLocation({ code: '', name: 'Custom' }, {})).toEqual({ kind: 'editor', key: 'Custom' });
	expect(cotiLocation(site, { KBYX: { ...saved, lat: 91 } }).kind).toBe('editor');
	expect(cotiLocation({ ...site, lat: NaN, lon: 190 }, {}).kind).toBe('catalog');
});

import { vi, afterEach } from 'vitest';
import { loadSiteData, loadKnownSitesSeed, setSiteLocation } from '../platform/siteData';
afterEach(() => vi.unstubAllGlobals());
it('no asocia una ubicación guardada a una clave vacía', () => {
	expect(cotiLocation({ code: ' ', name: '' }, { '': saved }).kind).toBe('noKey');
	expect(cotiLocation({ ...site, lat: 0, lon: 0 }, {}).kind).toBe('embedded');
});
it('cancelar conserva el estado, guardar permite reintentar y el catálogo respeta ajustes', async () => {
	const data = new Map();
	vi.stubGlobal('localStorage', {
		getItem: (k: string) => data.get(k),
		setItem: (k: string, v: string) => data.set(k, v)
	});
	const custom = { name: 'Local', code: '' };
	for (let i = 0; i < 2; i++)
		expect(cotiLocation(custom, await loadSiteData()).kind).toBe('editor');
	await expect(setSiteLocation('Local', { ...saved, lon: 181 })).rejects.toThrow();
	await setSiteLocation('Local', saved);
	await setSiteLocation('KBYX', saved);
	const store = await loadKnownSitesSeed();
	expect(store.KBYX.lat).toBe(0);
	expect(cotiLocation(custom, store).kind).toBe('saved');
});
it('propaga el bloqueo sin guardar', async () => {
	vi.stubGlobal('localStorage', {
		getItem: () => null,
		setItem: () => {
			throw Error('blocked');
		}
	});
	await expect(loadKnownSitesSeed()).rejects.toThrow('blocked');
	await expect(setSiteLocation('Local', saved)).rejects.toThrow('blocked');
	expect(await loadSiteData()).toEqual({});
});
