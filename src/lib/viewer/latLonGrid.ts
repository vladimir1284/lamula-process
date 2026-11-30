import Feature from 'ol/Feature';
import type { FeatureLike } from 'ol/Feature';
import LineString from 'ol/geom/LineString';
import Point from 'ol/geom/Point';
import { Style, Stroke, Text, Fill } from 'ol/style';
import { fromLonLat } from 'ol/proj';
import { overlayRgba, overlayOutline, type OverlayBaseColor } from './overlayLineStyle';

/**
 * Lat/lon graticule for the PPI overlay, same family as rings.ts/radials.ts. It is drawn over the
 * visible map area (not the radar extent) and its spacing adapts to the zoom. In Web Mercator
 * (EPSG:3857) a meridian (constant lon) projects to an exactly vertical line and a parallel
 * (constant lat) to an exactly horizontal one -- x depends only on lon, y only on lat -- so each
 * line only needs its two endpoints, no interpolated segments.
 */

/** Floor for steps -- guards the index loops below and the adaptive refinement from running away. */
const MIN_STEP_DEG = 0.0001;
/** The grid aims for between MIN_LINES and MAX_LINES lines per axis across the visible span. */
const MIN_LINES = 3;
const MAX_LINES = 14;

export interface GridBounds {
	minLon: number;
	maxLon: number;
	minLat: number;
	maxLat: number;
}

export interface LatLonGridOptions {
	/** Visible map area (plus any margin the caller wants), degrees. The grid fills THIS, not the
	 * radar coverage, so it follows pan/zoom. */
	bounds: GridBounds;
	/** Where labels go: lines are drawn over `bounds` (wider than the screen so a drag shows no bare
	 * edge) but a label must sit at the VISIBLE edge or it would be off-screen. Defaults to `bounds`. */
	labelBounds?: GridBounds;
	/** Spacing between parallels, degrees latitude (already adapted, see `adaptiveStepDeg`). */
	stepLatDeg: number;
	/** Spacing between meridians, degrees longitude. */
	stepLonDeg: number;
	/** Label each line with its coordinate. Default true. */
	labels?: boolean;
}

function stepUp(step: number): number {
	const e = 10 ** Math.floor(Math.log10(step) + 1e-9);
	const m = step / e;
	return m < 1.5 ? 2 * e : m < 3.5 ? 5 * e : 10 * e;
}

function stepDown(step: number): number {
	const e = 10 ** Math.floor(Math.log10(step) + 1e-9);
	const m = step / e;
	return m < 1.5 ? 0.5 * e : m < 3.5 ? e : 2 * e;
}

/**
 * Keeps the user's preferred spacing when it yields a readable number of lines for the visible
 * span, and otherwise walks the 1-2-5 sequence (coarser when zoomed out, finer when zoomed in) so
 * the grid never turns into a solid mesh nor disappears.
 */
export function adaptiveStepDeg(preferredDeg: number, spanDeg: number): number {
	let step = Math.max(MIN_STEP_DEG, preferredDeg);
	if (!(spanDeg > 0)) return step;
	for (let i = 0; i < 40 && spanDeg / step > MAX_LINES; i++) step = stepUp(step);
	for (let i = 0; i < 40 && spanDeg / step < MIN_LINES && step > MIN_STEP_DEG * 2; i++)
		step = stepDown(step);
	return Math.max(MIN_STEP_DEG, step);
}

/** Fewest decimals that print `step` exactly (0.5 -> 1, 0.25 -> 2, 2 -> 0). */
function decimalsFor(step: number): number {
	for (let d = 0; d <= 4; d++) {
		if (Math.abs(step * 10 ** d - Math.round(step * 10 ** d)) < 1e-6) return d;
	}
	return 4;
}

export function latLonGridFeatures(opts: LatLonGridOptions): Feature[] {
	const { minLon, maxLon, minLat, maxLat } = opts.bounds;
	const lb = opts.labelBounds ?? opts.bounds;
	const labels = opts.labels ?? true;
	const stepLat = Math.max(MIN_STEP_DEG, opts.stepLatDeg);
	const stepLon = Math.max(MIN_STEP_DEG, opts.stepLonDeg);
	const latDecimals = decimalsFor(stepLat);
	const lonDecimals = decimalsFor(stepLon);

	const feats: Feature[] = [];

	// Integer indices instead of `lat += step`: no float drift, and lines land on exact multiples.
	for (let i = Math.ceil(minLat / stepLat); i <= Math.floor(maxLat / stepLat); i++) {
		const lat = i * stepLat;
		const p0 = fromLonLat([minLon, lat]) as [number, number];
		const p1 = fromLonLat([maxLon, lat]) as [number, number];
		const line = new Feature(new LineString([p0, p1]));
		line.set('kind', 'grid');
		feats.push(line);
		if (labels) {
			const label = new Feature(new Point(fromLonLat([lb.maxLon, lat])));
			label.set('kind', 'grid-label');
			label.set('axis', 'lat');
			label.set('text', `${lat.toFixed(latDecimals)}°`);
			feats.push(label);
		}
	}

	for (let i = Math.ceil(minLon / stepLon); i <= Math.floor(maxLon / stepLon); i++) {
		const lon = i * stepLon;
		const p0 = fromLonLat([lon, minLat]) as [number, number];
		const p1 = fromLonLat([lon, maxLat]) as [number, number];
		const line = new Feature(new LineString([p0, p1]));
		line.set('kind', 'grid');
		feats.push(line);
		if (labels) {
			const label = new Feature(new Point(fromLonLat([lon, lb.maxLat])));
			label.set('kind', 'grid-label');
			label.set('axis', 'lon');
			label.set('text', `${lon.toFixed(lonDecimals)}°`);
			feats.push(label);
		}
	}

	return feats;
}

/** Style factory so color/width follow the shared overlay-line settings (group config covering
 * rings/radials/grid) instead of a fixed white. */
export function makeLatLonGridStyle(
	base: OverlayBaseColor,
	widthPx: number,
	dashed = true
): (feature: FeatureLike) => Style {
	const outline = overlayOutline(base);
	return (feature) => {
		const kind = feature.get('kind');
		if (kind === 'grid-label') {
			return new Style({
				text: new Text({
					text: feature.get('text'),
					font: '10px sans-serif',
					fill: new Fill({ color: overlayRgba(base, 0.6) }),
					stroke: new Stroke({ color: overlayRgba(outline, 0.7), width: 2 }),
					// anchored just inside the visible edge: parallels on the right, meridians on top
					...(feature.get('axis') === 'lat'
						? { textAlign: 'right' as const, offsetX: -4, offsetY: -6 }
						: { textBaseline: 'top' as const, offsetY: 6 })
				})
			});
		}
		return new Style({
			stroke: new Stroke({
				color: overlayRgba(base, 0.15),
				width: widthPx,
				lineDash: dashed ? [1, 3] : undefined
			})
		});
	};
}
