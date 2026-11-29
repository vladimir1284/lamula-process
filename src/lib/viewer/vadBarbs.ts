import Feature from 'ol/Feature';
import type { FeatureLike } from 'ol/Feature';
import Point from 'ol/geom/Point';
import { Style, Icon, Text, Fill, Stroke } from 'ol/style';
import { binVadLevels, type HeightBinStep, type VadProfileLevel } from '$lib/products/vadProfile';
import { formatAltitudeM, type UnitSystem } from '$lib/units';
import { drawBarb, barbSpec } from './windBarbs';
import { overlayRgba, overlayOutline, type OverlayBaseColor } from './overlayLineStyle';

/**
 * VAD wind column for the PPI map: one barb per height level, stacked beside the radar site marker
 * like a miniature VWP anchored to the map (issue #2, option 2). Levels come from the same
 * `computeVadProfile` result the VAD panel's table shows -- levels that failed the fit/symmetry
 * quality tests are never produced by it, so they are never drawn either.
 */

export interface VadBarbEntry {
	heightM: number;
	speedKts: number;
	directionDeg: number;
}

/** Overlay data from the profile: the same binned levels the panel shows at the same step. */
export function vadBarbEntries(
	levels: VadProfileLevel[],
	step: HeightBinStep = '1km'
): VadBarbEntry[] {
	return binVadLevels(levels, step).map((l) => ({
		heightM: l.heightM,
		speedKts: l.speedKts,
		directionDeg: l.directionDeg
	}));
}

/** Px between stacked barbs, and the offset of the column from the site marker. */
export const COLUMN_SPACING_PX = 24;
export const COLUMN_X_PX = 40;
export const COLUMN_Y0_PX = 22;
/** Smallest spacing that keeps adjacent barbs readable; below it the column simply clips. */
export const COLUMN_MIN_SPACING_PX = 12;
/** Px kept free above the topmost barb so it is not glued to the map edge. */
const COLUMN_TOP_MARGIN_PX = 14;

/**
 * Spacing that fits `count` barbs in the `roomAbovePx` between the site marker and the top of the
 * map: full spacing when there is room, squeezed (down to a readable minimum) in small windows.
 */
export function columnSpacingPx(count: number, roomAbovePx: number): number {
	if (count <= 1 || !Number.isFinite(roomAbovePx)) return COLUMN_SPACING_PX;
	const fit = (roomAbovePx - COLUMN_Y0_PX - COLUMN_TOP_MARGIN_PX) / (count - 1);
	return Math.max(COLUMN_MIN_SPACING_PX, Math.min(COLUMN_SPACING_PX, fit));
}

/**
 * Draw every `stride`-th level (always including the lowest) when even the minimum spacing cannot
 * fit all `count` barbs in `roomAbovePx`; 1 means draw all of them.
 */
export function columnStride(count: number, roomAbovePx: number): number {
	if (count <= 1 || !Number.isFinite(roomAbovePx)) return 1;
	const fits =
		Math.floor((roomAbovePx - COLUMN_Y0_PX - COLUMN_TOP_MARGIN_PX) / COLUMN_MIN_SPACING_PX) + 1;
	return Math.max(1, Math.ceil(count / Math.max(1, fits)));
}

/** Levels left out by thinning: shown ones are rows 0, stride, 2*stride... */
export function hiddenLevelCount(count: number, stride: number): number {
	if (stride <= 1 || count <= 0) return 0;
	return count - Math.ceil(count / stride);
}

export function vadBarbFeatures(entries: VadBarbEntry[], center3857: [number, number]): Feature[] {
	return entries.map((e, i) => {
		const f = new Feature(new Point(center3857));
		f.set('kind', 'vad-barb');
		f.set('row', i);
		f.set('heightM', e.heightM);
		f.set('speedKts', e.speedKts);
		f.set('directionDeg', e.directionDeg);
		return f;
	});
}

const ICON_LOGICAL_PX = 64;
const ICON_RATIO = 2;
const iconCache = new Map<string, HTMLCanvasElement>();

/**
 * One canvas per (speed glyph, whole-degree direction, color). The direction is baked into the
 * bitmap instead of using the Icon's `rotation`: OpenLayers rotates `displacement` together with
 * the icon, which scattered the barbs around the site instead of stacking them in a column.
 */
function barbCanvas(spdKts: number, dirDeg: number, base: OverlayBaseColor): HTMLCanvasElement {
	const dir = Math.round(dirDeg) % 360;
	const key = `${JSON.stringify(barbSpec(spdKts))}|${dir}|${base}`;
	const hit = iconCache.get(key);
	if (hit) return hit;
	const c = document.createElement('canvas');
	c.width = c.height = ICON_LOGICAL_PX * ICON_RATIO;
	const ctx = c.getContext('2d');
	if (ctx) {
		ctx.scale(ICON_RATIO, ICON_RATIO);
		drawBarb(ctx, ICON_LOGICAL_PX / 2, ICON_LOGICAL_PX / 2, spdKts, dir, {
			scale: 0.75,
			color: overlayRgba(base, 0.95),
			haloColor: overlayRgba(overlayOutline(base), 0.6)
		});
	}
	iconCache.set(key, c);
	return c;
}

export function makeVadBarbStyle(
	base: OverlayBaseColor,
	unitSystem: UnitSystem,
	spacingPx: number = COLUMN_SPACING_PX,
	stride: number = 1,
	total: number = 0
): (feature: FeatureLike) => Style | undefined {
	const outline = overlayOutline(base);
	return (feature) => {
		const row = feature.get('row') as number;
		if (stride > 1 && row % stride !== 0) return undefined;
		const dy = COLUMN_Y0_PX + Math.floor(row / stride) * spacingPx;
		const hidden = hiddenLevelCount(total, stride);
		const isTop = row === Math.floor((total - 1) / stride) * stride;
		const label = formatAltitudeM(feature.get('heightM') as number, unitSystem, 0);
		const spd = feature.get('speedKts') as number;
		const dir = feature.get('directionDeg') as number;
		return new Style({
			image: new Icon({
				img: barbCanvas(spd, dir, base),
				scale: 1 / ICON_RATIO,
				displacement: [COLUMN_X_PX, dy]
			}),
			text: new Text({
				text: hidden > 0 && isTop ? `${label} (+${hidden})` : label,
				font: '10px monospace',
				textAlign: 'left',
				offsetX: COLUMN_X_PX + 22,
				offsetY: -dy,
				fill: new Fill({ color: overlayRgba(base, 0.9) }),
				stroke: new Stroke({ color: overlayRgba(outline, 0.7), width: 2 })
			})
		});
	};
}
