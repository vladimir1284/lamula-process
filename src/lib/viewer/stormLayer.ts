import Feature from 'ol/Feature';
import type { FeatureLike } from 'ol/Feature';
import Point from 'ol/geom/Point';
import LineString from 'ol/geom/LineString';
import Circle from 'ol/geom/Circle';
import { Style, Circle as CircleStyle, Fill, Stroke, Text } from 'ol/style';
import { mercatorScaleAtLat, siteCenter3857 } from '$lib/geo';
import type { Mesocyclone, StormCell } from '$lib/parsers/nexrad-l3/storms';

/** NEXRAD L3 storm cells (NST) and mesocyclones/TVS (NMD) over the PPI. Positions are
 * radar-centric km placed with the same flat-plane convention as the radar image itself
 * (`geo/extent.ts`), so a cell sits on the echo core it was tracked from. */

export interface StormData {
	cells: StormCell[];
	mesos: Mesocyclone[];
}

export type StormHover = { kind: 'cell'; cell: StormCell } | { kind: 'meso'; meso: Mesocyclone };

type XY = [number, number];

function projector(siteLon: number, siteLat: number): (xKm: number, yKm: number) => XY {
	const [cx, cy] = siteCenter3857(siteLon, siteLat);
	const k = 1000 * mercatorScaleAtLat(siteLat);
	return (x, y) => [cx + x * k, cy + y * k];
}

export function stormFeatures(data: StormData, siteLon: number, siteLat: number): Feature[] {
	const at = projector(siteLon, siteLat);
	const k = 1000 * mercatorScaleAtLat(siteLat);
	const out: Feature[] = [];
	for (const c of data.cells) {
		const here = at(c.xKm, c.yKm);
		if (c.past.length > 0) {
			const f = new Feature(new LineString([here, ...c.past.map(([x, y]) => at(x, y))]));
			f.set('role', 'past');
			out.push(f);
		}
		if (c.forecast.length > 0) {
			const f = new Feature(new LineString([here, ...c.forecast.map(([x, y]) => at(x, y))]));
			f.set('role', 'forecast');
			out.push(f);
		}
		const f = new Feature(new Point(here));
		f.set('role', 'cell');
		f.set('label', c.id);
		f.set('hover', { kind: 'cell', cell: c } satisfies StormHover);
		out.push(f);
	}
	for (const m of data.mesos) {
		// Real radius, but never smaller than a visible ring at regional zoom.
		const f = new Feature(new Circle(at(m.xKm, m.yKm), Math.max(m.radiusKm, 1) * k));
		f.set('role', m.tvs ? 'tvs' : 'meso');
		f.set('label', m.tvs ? 'TVS' : '');
		f.set('hover', { kind: 'meso', meso: m } satisfies StormHover);
		out.push(f);
	}
	return out;
}

const WHITE = 'rgba(255,255,255,0.95)';
const HALO = 'rgba(0,0,0,0.7)';

const cache = new Map<string, Style>();
function memo(key: string, make: () => Style): Style {
	let s = cache.get(key);
	if (!s) cache.set(key, (s = make()));
	return s;
}

function label(text: string, dy: number, color: string): Text {
	return new Text({
		text,
		font: '600 11px ui-monospace, monospace',
		fill: new Fill({ color: color }),
		stroke: new Stroke({ color: HALO, width: 3 }),
		offsetY: dy
	});
}

export function stormStyle(feature: FeatureLike): Style {
	switch (feature.get('role')) {
		case 'past':
			return memo(
				'past',
				() => new Style({ stroke: new Stroke({ color: 'rgba(255,255,255,0.75)', width: 1.5 }) })
			);
		case 'forecast':
			return memo(
				'forecast',
				() => new Style({ stroke: new Stroke({ color: '#ffe066', width: 1.5, lineDash: [6, 5] }) })
			);
		case 'meso':
			return memo(
				'meso',
				() =>
					new Style({
						stroke: new Stroke({ color: '#ff4d4d', width: 2.5 }),
						fill: new Fill({ color: 'rgba(255,77,77,0.18)' })
					})
			);
		case 'tvs':
			return memo(
				'tvs',
				() =>
					new Style({
						stroke: new Stroke({ color: '#ff2bd6', width: 3.5 }),
						fill: new Fill({ color: 'rgba(255,43,214,0.25)' }),
						text: label('TVS', 0, '#ff9cf0')
					})
			);
		default: {
			const id = (feature.get('label') as string) ?? '';
			return memo(
				'cell:' + id,
				() =>
					new Style({
						image: new CircleStyle({
							radius: 5,
							fill: new Fill({ color: 'rgba(0,0,0,0.35)' }),
							stroke: new Stroke({ color: WHITE, width: 2 })
						}),
						text: label(id, -14, WHITE)
					})
			);
		}
	}
}

/** Readout lines for a hovered feature; only attributes the product actually carried. */
export function hoverLines(h: StormHover): Array<[string, string]> {
	const rows: Array<[string, string]> = [];
	if (h.kind === 'cell') {
		const c = h.cell;
		rows.push(['ID', c.id]);
		rows.push(['AZ / RAN', `${c.azimuthDeg.toFixed(0)}° / ${c.rangeKm.toFixed(0)} km`]);
		if (c.isNew) rows.push(['MVT', 'NEW']);
		else if (c.movementDeg !== undefined)
			rows.push(['MVT', `${c.movementDeg}° / ${c.movementKt} kt`]);
		if (c.dbzMax !== undefined) {
			rows.push(['dBZ max', `${c.dbzMax} @ ${c.dbzMaxHeightKft?.toFixed(1)} kft`]);
		}
	} else {
		const m = h.meso;
		rows.push(['ID', m.id || '—']);
		rows.push(['AZ / RAN', `${m.azimuthDeg.toFixed(0)}° / ${m.rangeKm.toFixed(0)} km`]);
		rows.push(['RADIO', `${m.radiusKm} km`]);
		if (m.strengthRank !== undefined) rows.push(['SR', String(m.strengthRank)]);
		if (m.lowLevelRvKt !== undefined)
			rows.push(['RV / DV', `${m.lowLevelRvKt} / ${m.lowLevelDvKt} kt`]);
		if (m.baseKft !== undefined) rows.push(['BASE / DEPTH', `${m.baseKft} / ${m.depthKft} kft`]);
		if (m.tvs !== undefined) rows.push(['TVS', m.tvs ? 'Y' : 'N']);
	}
	return rows;
}
