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
	unitSystem: UnitSystem
): (feature: FeatureLike) => Style {
	const outline = overlayOutline(base);
	return (feature) => {
		const row = feature.get('row') as number;
		const dy = COLUMN_Y0_PX + row * COLUMN_SPACING_PX;
		const spd = feature.get('speedKts') as number;
		const dir = feature.get('directionDeg') as number;
		return new Style({
			image: new Icon({
				img: barbCanvas(spd, dir, base),
				scale: 1 / ICON_RATIO,
				displacement: [COLUMN_X_PX, dy]
			}),
			text: new Text({
				text: formatAltitudeM(feature.get('heightM') as number, unitSystem, 0),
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
