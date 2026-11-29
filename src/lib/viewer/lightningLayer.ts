import Feature from 'ol/Feature';
import type { FeatureLike } from 'ol/Feature';
import Point from 'ol/geom/Point';
import { Style, Circle as CircleStyle, Fill, Stroke } from 'ol/style';
import { fromLonLat } from 'ol/proj';
import type { Flash } from '$lib/external/glm/parseGlm';

/** Lightning flashes (GOES GLM) as points, colored by age inside the scan window: newest is
 * bright yellow, oldest fades to deep orange. */

export interface LightningData {
	flashes: Flash[];
	startMs: number;
	endMs: number;
}

/** 0 = oldest edge of the window, 1 = newest. Clamped. */
export function flashAgeFraction(timeMs: number, startMs: number, endMs: number): number {
	if (endMs <= startMs) return 1;
	return Math.min(1, Math.max(0, (timeMs - startMs) / (endMs - startMs)));
}

/** Yellow (new) -> orange-red (old). */
export function flashColor(frac: number): string {
	const g = Math.round(90 + 150 * frac);
	return `rgb(255,${g},${Math.round(30 * frac)})`;
}

export function lightningFeatures(data: LightningData): Feature[] {
	return data.flashes.map((f) => {
		const feat = new Feature(new Point(fromLonLat([f.lon, f.lat])));
		feat.set('frac', flashAgeFraction(f.timeMs, data.startMs, data.endMs));
		return feat;
	});
}

const styleCache = new Map<number, Style>();
export function lightningStyle(feature: FeatureLike): Style {
	// Quantise to 8 age buckets: a few hundred points share eight Style objects.
	const bucket = Math.round((feature.get('frac') as number) * 7);
	let s = styleCache.get(bucket);
	if (!s) {
		s = new Style({
			image: new CircleStyle({
				radius: 3.5,
				fill: new Fill({ color: flashColor(bucket / 7) }),
				stroke: new Stroke({ color: 'rgba(0,0,0,0.7)', width: 1 })
			})
		});
		styleCache.set(bucket, s);
	}
	return s;
}
