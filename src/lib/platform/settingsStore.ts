import { isTauri } from '@tauri-apps/api/core';
import type { UnitSystem } from '$lib/units';
import type { BaseMapId } from '$lib/viewer/baseMaps';

/**
 * App-wide user preferences, persisted in the browser. Same web-only localStorage pattern as
 * config.ts / siteData.ts / paletteStore.ts -- see config.ts for the Tauri caveat.
 */

export type ThemeMode = 'dark' | 'light' | 'system';

/** Shared line style for range rings, azimuth radials, and the lat/lon grid (grouped as one
 * style, not per-overlay). 'auto' = white on a dark base map ('off'/'carto-dark'), black
 * otherwise -- see `baseMaps.ts`'s `isDarkBaseMap`. */
export type OverlayLineColor = 'auto' | 'white' | 'black';

export interface AppSettings {
	unitSystem: UnitSystem;
	baseMap: BaseMapId;
	/** UI color scheme. 'system' follows the OS `prefers-color-scheme`. */
	themeMode: ThemeMode;
	showRings: boolean;
	showRadials: boolean;
	/** Lat/lon graticule on new map windows. */
	showLatLonGrid: boolean;
	/** Radar-data opacity (0-1) on new map windows. */
	dataOpacity: number;
	/** Line color for range rings, azimuth radials, and the lat/lon grid, as a group. */
	overlayLineColor: OverlayLineColor;
	/** Line width (px) for range rings, azimuth radials, and the lat/lon grid, as a group. */
	overlayLineWidthPx: number;
	/** Dashed (true) or continuous (false) lines, per overlay. */
	ringsDashed: boolean;
	radialsDashed: boolean;
	gridDashed: boolean;
	/** Spacing between range rings, km. */
	ringsStepKm: number;
	/** Spacing between azimuth radials, degrees. */
	radialsStepDeg: number;
	/** Lat/lon grid spacing, degrees -- latitude and longitude are independent since the grid is
	 * two-dimensional and each axis can need a different step at a given site latitude. */
	gridStepLatDeg: number;
	gridStepLonDeg: number;
	/** Z-R rain-rate coefficients (R = (Z/A)^(1/B)), seed newly-opened RAIN windows' own editable
	 * a/b fields -- see legacy/Units/Configuration.pas `Rain_A`/`Rain_B`. */
	zrA: number;
	zrB: number;
	/** Seeds newly-opened map windows' scale-legend visibility. */
	showScale: boolean;
	/** Seeds newly-opened map windows' radar site marker visibility. */
	showSiteMarker: boolean;
	/** Seeds newly-opened map windows' cross-section/RHI cut-guide visibility. Independent of
	 * whether the pick mode is armed -- see `PpiMap.svelte`'s `showCutGuide` prop doc. */
	showCutGuide: boolean;
	/** Seeds newly-opened map windows' VAD wind-barb column (needs a velocity channel). */
	showVadBarbs: boolean;
	/** Seeds newly-opened RHI/cross-section windows' raster interpolation (Pixi `scaleMode`). */
	imageSmoothing: boolean;
	/** Radial-speckle despeckle filter run length, in metres (see `pipeline/applySpeckleFilter.ts`).
	 * 0 disables the filter -- same "0 = off" convention as legacy's `Radial_Speckle`. */
	speckleDistanceM: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
	unitSystem: 'metric',
	baseMap: 'carto-dark',
	themeMode: 'system',
	showRings: true,
	showRadials: false,
	showLatLonGrid: false,
	dataOpacity: 0.8,
	overlayLineColor: 'auto',
	overlayLineWidthPx: 1,
	ringsDashed: false,
	radialsDashed: true,
	gridDashed: true,
	ringsStepKm: 50,
	radialsStepDeg: 30,
	gridStepLatDeg: 1,
	gridStepLonDeg: 1,
	zrA: 300,
	zrB: 1.4,
	showScale: false,
	showSiteMarker: true,
	showCutGuide: true,
	showVadBarbs: false,
	imageSmoothing: false,
	speckleDistanceM: 0
};
const STORAGE_KEY = 'lamula-process:settings';

function isUnitSystem(x: unknown): x is UnitSystem {
	return x === 'metric' || x === 'imperial';
}

function isThemeMode(x: unknown): x is ThemeMode {
	return x === 'dark' || x === 'light' || x === 'system';
}

function isOverlayLineColor(x: unknown): x is OverlayLineColor {
	return x === 'auto' || x === 'white' || x === 'black';
}

export async function loadSettings(): Promise<AppSettings> {
	if (isTauri()) throw new Error('Tauri settings store not implemented yet');
	const raw = localStorage.getItem(STORAGE_KEY);
	if (!raw) return { ...DEFAULT_SETTINGS };
	try {
		const parsed = JSON.parse(raw);
		return {
			unitSystem: isUnitSystem(parsed.unitSystem) ? parsed.unitSystem : DEFAULT_SETTINGS.unitSystem,
			baseMap: typeof parsed.baseMap === 'string' ? parsed.baseMap : DEFAULT_SETTINGS.baseMap,
			themeMode: isThemeMode(parsed.themeMode) ? parsed.themeMode : DEFAULT_SETTINGS.themeMode,
			showRings:
				typeof parsed.showRings === 'boolean' ? parsed.showRings : DEFAULT_SETTINGS.showRings,
			showLatLonGrid:
				typeof parsed.showLatLonGrid === 'boolean'
					? parsed.showLatLonGrid
					: DEFAULT_SETTINGS.showLatLonGrid,
			dataOpacity:
				typeof parsed.dataOpacity === 'number' && parsed.dataOpacity >= 0 && parsed.dataOpacity <= 1
					? parsed.dataOpacity
					: DEFAULT_SETTINGS.dataOpacity,
			showRadials:
				typeof parsed.showRadials === 'boolean' ? parsed.showRadials : DEFAULT_SETTINGS.showRadials,
			overlayLineColor: isOverlayLineColor(parsed.overlayLineColor)
				? parsed.overlayLineColor
				: DEFAULT_SETTINGS.overlayLineColor,
			overlayLineWidthPx:
				typeof parsed.overlayLineWidthPx === 'number'
					? parsed.overlayLineWidthPx
					: DEFAULT_SETTINGS.overlayLineWidthPx,
			ringsDashed:
				typeof parsed.ringsDashed === 'boolean' ? parsed.ringsDashed : DEFAULT_SETTINGS.ringsDashed,
			radialsDashed:
				typeof parsed.radialsDashed === 'boolean'
					? parsed.radialsDashed
					: DEFAULT_SETTINGS.radialsDashed,
			gridDashed:
				typeof parsed.gridDashed === 'boolean' ? parsed.gridDashed : DEFAULT_SETTINGS.gridDashed,
			ringsStepKm:
				typeof parsed.ringsStepKm === 'number' ? parsed.ringsStepKm : DEFAULT_SETTINGS.ringsStepKm,
			radialsStepDeg:
				typeof parsed.radialsStepDeg === 'number'
					? parsed.radialsStepDeg
					: DEFAULT_SETTINGS.radialsStepDeg,
			gridStepLatDeg:
				typeof parsed.gridStepLatDeg === 'number'
					? parsed.gridStepLatDeg
					: DEFAULT_SETTINGS.gridStepLatDeg,
			gridStepLonDeg:
				typeof parsed.gridStepLonDeg === 'number'
					? parsed.gridStepLonDeg
					: DEFAULT_SETTINGS.gridStepLonDeg,
			zrA: typeof parsed.zrA === 'number' ? parsed.zrA : DEFAULT_SETTINGS.zrA,
			zrB: typeof parsed.zrB === 'number' ? parsed.zrB : DEFAULT_SETTINGS.zrB,
			showScale:
				typeof parsed.showScale === 'boolean' ? parsed.showScale : DEFAULT_SETTINGS.showScale,
			showSiteMarker:
				typeof parsed.showSiteMarker === 'boolean'
					? parsed.showSiteMarker
					: DEFAULT_SETTINGS.showSiteMarker,
			showCutGuide:
				typeof parsed.showCutGuide === 'boolean'
					? parsed.showCutGuide
					: DEFAULT_SETTINGS.showCutGuide,
			showVadBarbs:
				typeof parsed.showVadBarbs === 'boolean'
					? parsed.showVadBarbs
					: DEFAULT_SETTINGS.showVadBarbs,
			imageSmoothing:
				typeof parsed.imageSmoothing === 'boolean'
					? parsed.imageSmoothing
					: DEFAULT_SETTINGS.imageSmoothing,
			speckleDistanceM:
				typeof parsed.speckleDistanceM === 'number'
					? parsed.speckleDistanceM
					: DEFAULT_SETTINGS.speckleDistanceM
		};
	} catch {
		return { ...DEFAULT_SETTINGS };
	}
}

export async function saveSettings(settings: AppSettings): Promise<void> {
	if (isTauri()) throw new Error('Tauri settings store not implemented yet');
	localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}
