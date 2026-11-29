import type {
	CirclePacket,
	Level3Product,
	MarkerPacket,
	ScitPacket,
	StormIdPacket,
	SymbologyPacket,
	TextPacket
} from './level3';

// NST (58, Storm Tracking Information) and NMD (141, Mesocyclone Detection) read on top of the
// generic Level III container. Positions are radar-centric km (east, north) in the ICD's AEQD
// plane; the map layer places them with the same flat-plane convention as the radar image.
// Attribute extraction ports the regexes validated against the real feed in nexrad-l3-pipeline
// (`ingest/phenomena/parse.py`), whose output is the test oracle.

export const NST_CODE = 58;
export const NMD_CODE = 141;

export interface StormCell {
	id: string;
	xKm: number;
	yKm: number;
	azimuthDeg: number;
	rangeKm: number;
	/** Cell motion from the tabular page. `isNew` cells have no motion. */
	movementDeg?: number;
	movementKt?: number;
	isNew?: boolean;
	/** GAB values: absent for cells whose page could not be paired with its IDs. Never guessed. */
	dbzMax?: number;
	dbzMaxHeightKft?: number;
	/** Past/forecast positions, km, excluding the current position. */
	past: Array<[number, number]>;
	forecast: Array<[number, number]>;
}

export interface Mesocyclone {
	/** Circulation ID as labelled on the map ('' when no label is paired). */
	id: string;
	xKm: number;
	yKm: number;
	radiusKm: number;
	azimuthDeg: number;
	rangeKm: number;
	strengthRank?: number;
	stormId?: string;
	lowLevelRvKt?: number;
	lowLevelDvKt?: number;
	baseKft?: number;
	depthKft?: number;
	maxRvKft?: number;
	maxRvKt?: number;
	tvs?: boolean;
	msi?: number;
	movementDeg?: number;
	movementKt?: number;
}

function polar(x: number, y: number): [number, number] {
	const az = ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;
	return [az, Math.hypot(x, y)];
}

const NST_ROW = /^\s*(\w\d)\s+(\d+)\/\s*(\d+)\s+(?:(\d+)\/\s*(\d+)|NEW)/gm;
const GAB_ID = /\b([A-Z]\d)\b/g;
const GAB_DBZM = /(\d+)\s+(\d+\.\d+)/g;

function gabAttrs(pages: TextPacket[][]): Map<string, { dbz: number; hgt: number }> {
	const out = new Map<string, { dbz: number; hgt: number }>();
	for (const page of pages) {
		let ids: string[] = [];
		let dbzm: Array<[string, string]> = [];
		for (const item of page) {
			const label = item.text.trim().slice(0, 8);
			if (label === 'STORM ID') ids = [...item.text.matchAll(GAB_ID)].map((m) => m[1]);
			else if (label === 'DBZM HGT') {
				dbzm = [...item.text.matchAll(GAB_DBZM)].map((m) => [m[1], m[2]]);
			}
		}
		// Pair only when both rows list the same number of cells; otherwise leave them blank.
		if (ids.length === dbzm.length) {
			ids.forEach((id, i) => out.set(id, { dbz: Number(dbzm[i][0]), hgt: Number(dbzm[i][1]) }));
		}
	}
	return out;
}

function flat(p: Level3Product): SymbologyPacket[] {
	return p.symbology.flat();
}

export function parseStormCells(p: Level3Product): StormCell[] {
	if (p.productCode !== NST_CODE) return [];
	const tab = new Map<string, { mv?: [number, number]; isNew: boolean }>();
	for (const page of p.tabularPages) {
		for (const m of page.matchAll(NST_ROW)) {
			tab.set(
				m[1],
				m[4] !== undefined ? { mv: [Number(m[4]), Number(m[5])], isNew: false } : { isNew: true }
			);
		}
	}
	const gab = gabAttrs(p.graphicPages);

	const ids: StormIdPacket[] = [];
	const tracks = new Map<
		string,
		{ past?: Array<[number, number]>; forecast?: Array<[number, number]> }
	>();
	for (const pkt of flat(p)) {
		if (pkt.kind === 'storm-id') ids.push(pkt);
		else if (pkt.kind === 'scit' && pkt.tracks.length > 0 && pkt.markers.length > 0) {
			const first: MarkerPacket = pkt.markers[0];
			const key = first.symbol === 'past storm position' ? 'past' : 'forecast';
			const track = pkt.tracks[0];
			const at = `${track[0][0]},${track[0][1]}`;
			const entry = tracks.get(at) ?? {};
			entry[key] = track.slice(1);
			tracks.set(at, entry);
		}
	}

	return ids.map((s) => {
		const t = tab.get(s.id);
		const g = gab.get(s.id);
		const tr = tracks.get(`${s.x},${s.y}`);
		const [azimuthDeg, rangeKm] = polar(s.x, s.y);
		return {
			id: s.id.trim(),
			xKm: s.x,
			yKm: s.y,
			azimuthDeg,
			rangeKm,
			...(t?.mv ? { movementDeg: t.mv[0], movementKt: t.mv[1] } : {}),
			...(t?.isNew ? { isNew: true } : {}),
			...(g ? { dbzMax: g.dbz, dbzMaxHeightKft: g.hgt } : {}),
			past: tr?.past ?? [],
			forecast: tr?.forecast ?? []
		};
	});
}

// CIRC AZRAN SR STM RV DV BASE DEPTH STMREL% MAXRV(kft kts) TVS [MOTION] MSI
const NMD_ROW =
	/^\s*(\d+)\s+(\d+)\/\s*(\d+)\s+(\d+)\s+(\w\d)\s+(\d+)\s+(-?\d+)\s+[<>]?\s*(\d+)\s+[<>]?\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+([YN])(?:\s+(\d+)\/\s*(\d+))?\s+(\d+)\s*$/gm;

export function parseMesocyclones(p: Level3Product): Mesocyclone[] {
	if (p.productCode !== NMD_CODE) return [];
	const tab = new Map<string, Partial<Mesocyclone>>();
	for (const page of p.tabularPages) {
		for (const m of page.matchAll(NMD_ROW)) {
			tab.set(m[1], {
				strengthRank: Number(m[4]),
				stormId: m[5],
				lowLevelRvKt: Number(m[6]),
				lowLevelDvKt: Number(m[7]),
				baseKft: Number(m[8]),
				depthKft: Number(m[9]),
				maxRvKft: Number(m[11]),
				maxRvKt: Number(m[12]),
				tvs: m[13] === 'Y',
				...(m[14] !== undefined ? { movementDeg: Number(m[14]), movementKt: Number(m[15]) } : {}),
				msi: Number(m[16])
			});
		}
	}
	const labels = new Map<string, string>();
	const circles: CirclePacket[] = [];
	for (const pkt of flat(p)) {
		if (pkt.kind === 'circle' && pkt.type === 'MDA') circles.push(pkt);
		else if (pkt.kind === 'text') labels.set(`${pkt.x},${pkt.y}`, pkt.text.trim());
	}
	return circles.map((c) => {
		const id = labels.get(`${c.x},${c.y}`) ?? '';
		const [azimuthDeg, rangeKm] = polar(c.x, c.y);
		return {
			id,
			xKm: c.x,
			yKm: c.y,
			radiusKm: c.radius ?? 0,
			azimuthDeg,
			rangeKm,
			...tab.get(id)
		};
	});
}

export type { ScitPacket };
