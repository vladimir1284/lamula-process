import BZip2 from 'bzip2-wasm';

// NEXRAD Level III product container (ICD 2620001): optional WMO/AWIPS text header, Message Header
// Block (18 B), Product Description Block (102 B), then optional bzip2-compressed remainder holding
// the Symbology / Graphic Alphanumeric / Tabular blocks. Offsets inside the PDB are in half-words
// from the start of the Message Header. Decoder structure and packet semantics follow MetPy's
// `Level3File` (used as the oracle for the fixtures; see test-fixtures/reference/nexrad-l3).
//
// Only the packets that NST (58) and NMD (141) use are decoded; an unknown packet inside a layer
// skips the rest of that layer instead of failing the whole product.

const MSG_HEADER_SIZE = 18;
const PDB_SIZE = 102;
/** Symbology packet positions are in 1/4 km units; graphic-block packets are in km. */
const SYM_POS_KM = 0.25;

export interface TextPacket {
	kind: 'text';
	x: number;
	y: number;
	text: string;
	color: number | null;
}
export interface MarkerPacket {
	kind: 'marker';
	/** past/forecast storm or MDA position, or the current storm position */
	symbol:
		| 'past storm position'
		| 'current storm position'
		| 'forecast storm position'
		| 'past MDA position'
		| 'forecast MDA position';
	x: number;
	y: number;
}
export interface StormIdPacket {
	kind: 'storm-id';
	id: string;
	x: number;
	y: number;
}
export interface CirclePacket {
	kind: 'circle';
	/** 'MDA' / 'TVS' / 'Mesocyclone' / ... */
	type: string;
	x: number;
	y: number;
	radius: number | null;
}
export interface ScitPacket {
	kind: 'scit';
	/** Linked-vector polylines (x,y km). The first point of the first track is the cell. */
	tracks: Array<Array<[number, number]>>;
	markers: MarkerPacket[];
}
export type SymbologyPacket = TextPacket | MarkerPacket | StormIdPacket | CirclePacket | ScitPacket;

export interface Level3Product {
	/** 3-letter feed id from the WMO header ('' when absent). */
	siteId: string;
	latDeg: number;
	lonDeg: number;
	/** Antenna height above MSL, feet (as stored). */
	heightFt: number;
	productCode: number;
	/** Volume start, epoch ms (UTC). */
	volTimeMs: number;
	genTimeMs: number;
	symbology: SymbologyPacket[][];
	/** Tabular block pages, lines joined by \n. */
	tabularPages: string[];
	/** Graphic Alphanumeric Block pages: text packets only. */
	graphicPages: TextPacket[][];
}

export class Level3Error extends Error {}

let bzip2Instance: Promise<BZip2> | null = null;
function getBzip2(): Promise<BZip2> {
	bzip2Instance ??= (async () => {
		const b = new BZip2();
		await b.init();
		return b;
	})();
	return bzip2Instance;
}

async function inflate(chunk: Uint8Array): Promise<Uint8Array> {
	const bz = await getBzip2();
	let guess = Math.max(chunk.length * 16, 1 << 16);
	for (;;) {
		try {
			return bz.decompress(chunk, guess);
		} catch (err) {
			if (!(err instanceof Error && /OUTBUFF_FULL/.test(err.message)) || guess >= 1 << 26) {
				throw err;
			}
			guess *= 2;
		}
	}
}

const WMO = /((?:NX|SD|NO)US)\d{2}[\s\w]+\w*(\w{3})\r\r\n/;

function latin1(buf: Uint8Array, start: number, end: number): string {
	let s = '';
	for (let i = start; i < end && i < buf.length; i++) s += String.fromCharCode(buf[i]);
	return s;
}

/** Skip the WMO header when present; returns [offset, siteId, wmoCode]. */
function wmoHeader(buf: Uint8Array): [number, string, string] {
	const m = WMO.exec(latin1(buf, 0, 64));
	if (!m) return [0, '', ''];
	return [m.index + m[0].length, m[2], m[1]];
}

class Reader {
	private readonly v: DataView;
	pos: number;
	constructor(
		private readonly buf: Uint8Array,
		pos = 0
	) {
		this.v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
		this.pos = pos;
	}
	get length(): number {
		return this.buf.length;
	}
	u16(): number {
		const x = this.v.getUint16(this.pos);
		this.pos += 2;
		return x;
	}
	i16(): number {
		const x = this.v.getInt16(this.pos);
		this.pos += 2;
		return x;
	}
	u32(): number {
		const x = this.v.getUint32(this.pos);
		this.pos += 4;
		return x;
	}
	i32(): number {
		const x = this.v.getInt32(this.pos);
		this.pos += 4;
		return x;
	}
	ascii(n: number): string {
		const s = latin1(this.buf, this.pos, this.pos + n);
		this.pos += n;
		return s;
	}
}

function nexradTimeMs(julianDate: number, secOfDay: number): number {
	return (julianDate - 1) * 86_400_000 + secOfDay * 1000;
}

const SYMBOL_MAP: Record<string, MarkerPacket['symbol'] | null> = {
	'!': 'past storm position',
	'"': 'current storm position',
	'#': 'forecast storm position',
	$: 'past MDA position',
	'%': 'forecast MDA position',
	' ': null
};

type RawText = { x: number; y: number; text: string; color: number | null };

function readUniformText(r: Reader, code: number, scale: number): RawText {
	const nBytes = r.u16();
	let color: number | null = null;
	let consumed = 4;
	if (code === 8) {
		color = r.u16();
		consumed = 6;
	}
	const x = r.i16() * scale;
	const y = r.i16() * scale;
	return { x, y, color, text: r.ascii(nBytes - consumed) };
}

function readMarkers(r: Reader, code: number, scale: number): MarkerPacket[] {
	const t = readUniformText(r, code, scale);
	const out: MarkerPacket[] = [];
	for (const c of t.text) {
		const symbol = SYMBOL_MAP[c];
		if (symbol) out.push({ kind: 'marker', symbol, x: t.x, y: t.y });
	}
	return out;
}

function readLinkedVector(r: Reader, scale: number): Array<[number, number]> {
	const nBytes = r.i16();
	const pts: Array<[number, number]> = [];
	for (let i = 0; i < nBytes / 4; i++) pts.push([r.i16() * scale, r.i16() * scale]);
	return pts;
}

const CIRCLE_TYPES: Record<number, string> = {
	3: 'Mesocyclone',
	11: '3D Correlated Shear',
	12: 'TVS',
	26: 'ETVS',
	13: 'Positive Hail',
	14: 'Probable Hail',
	15: 'Storm ID',
	19: 'HDA',
	25: 'STI Circle'
};
const POINT_FEATURES: Record<number, string> = {
	1: 'Mesocyclone (ext.)',
	3: 'Mesocyclone',
	5: 'TVS (Ext.)',
	6: 'ETVS (Ext.)',
	7: 'TVS',
	8: 'ETVS',
	9: 'MDA',
	10: 'MDA (Elev.)',
	11: 'MDA (Weak)'
};

/** Packets 3/11/12/13/14/15/19/20/25/26: repeating position records. */
function readPointPackets(r: Reader, code: number, scale: number): SymbologyPacket[] {
	const nBytes = r.u16();
	const end = r.pos + nBytes;
	const out: SymbologyPacket[] = [];
	while (r.pos < end) {
		const x = r.i16() * scale;
		const y = r.i16() * scale;
		if (code === 15) {
			out.push({ kind: 'storm-id', id: r.ascii(2), x, y });
		} else if (code === 3 || code === 11 || code === 25) {
			out.push({ kind: 'circle', type: CIRCLE_TYPES[code], x, y, radius: r.i16() * scale });
		} else if (code === 19) {
			r.pos += 6;
		} else if (code === 20) {
			const kind = r.u16();
			const attr = r.u16();
			out.push({
				kind: 'circle',
				type: POINT_FEATURES[kind] ?? `Unknown (${kind})`,
				x,
				y,
				radius: kind < 5 || kind > 8 ? attr * scale : null
			});
		} else {
			out.push({ kind: 'circle', type: CIRCLE_TYPES[code] ?? 'Unknown', x, y, radius: null });
		}
	}
	return out;
}

function readScit(r: Reader, scale: number): ScitPacket {
	const nBytes = r.u16();
	const end = r.pos + nBytes;
	const tracks: Array<Array<[number, number]>> = [];
	const markers: MarkerPacket[] = [];
	while (r.pos < end) {
		const next = r.u16();
		if (next === 6) tracks.push(readLinkedVector(r, scale));
		else if (next === 2) markers.push(...readMarkers(r, 2, scale));
		else if (next === 25) readPointPackets(r, 25, scale);
		else {
			r.pos = end; // unknown inner packet: drop the rest of this SCIT packet
		}
	}
	return { kind: 'scit', tracks, markers };
}

function readSymbologyPacket(r: Reader, code: number, scale: number): SymbologyPacket[] | null {
	switch (code) {
		case 1:
		case 8: {
			const t = readUniformText(r, code, scale);
			return [{ kind: 'text', ...t }];
		}
		case 2:
			return readMarkers(r, 2, scale);
		case 3:
		case 11:
		case 12:
		case 13:
		case 14:
		case 15:
		case 19:
		case 20:
		case 25:
		case 26:
			return readPointPackets(r, code, scale);
		case 23:
		case 24:
			return [readScit(r, scale)];
		default:
			return null;
	}
}

function readSymbology(
	buf: Uint8Array,
	msgStart: number,
	offsetBytes: number
): SymbologyPacket[][] {
	const r = new Reader(buf, msgStart + offsetBytes);
	if (r.i16() !== -1 || r.i16() !== 1) throw new Level3Error('bad symbology block header');
	r.u32(); // block length
	const nLayer = r.u16();
	const layers: SymbologyPacket[][] = [];
	for (let l = 0; l < nLayer; l++) {
		if (r.i16() !== -1) throw new Level3Error('bad symbology layer divider');
		const layerLen = r.u32();
		const layerEnd = r.pos + layerLen;
		const layer: SymbologyPacket[] = [];
		while (r.pos < layerEnd) {
			const pkt = readSymbologyPacket(r, r.u16(), SYM_POS_KM);
			if (pkt === null) {
				r.pos = layerEnd;
				break;
			}
			layer.push(...pkt);
		}
		layers.push(layer);
	}
	return layers;
}

function readGraphic(buf: Uint8Array, msgStart: number, offsetBytes: number): TextPacket[][] {
	const r = new Reader(buf, msgStart + offsetBytes);
	if (r.i16() !== -1 || r.i16() !== 2) throw new Level3Error('bad graphic block header');
	r.u32();
	const nPages = r.u16();
	const pages: TextPacket[][] = [];
	for (let p = 0; p < nPages; p++) {
		r.u16(); // page number
		const size = r.u16();
		const end = r.pos + size;
		const items: TextPacket[] = [];
		while (r.pos < end) {
			const code = r.u16();
			if (code === 1 || code === 8) {
				items.push({ kind: 'text', ...readUniformText(r, code, 1) });
			} else {
				r.pos = end;
			}
		}
		pages.push(items);
	}
	return pages;
}

function readTabular(buf: Uint8Array, msgStart: number, offsetBytes: number): string[] {
	const r = new Reader(buf, msgStart + offsetBytes);
	if (r.i16() !== -1 || r.i16() !== 3) throw new Level3Error('bad tabular block header');
	r.u32();
	r.pos += MSG_HEADER_SIZE + PDB_SIZE; // secondary message + PDB copies
	if (r.i16() !== -1) throw new Level3Error('bad tabular block divider');
	const nPages = r.i16();
	const pages: string[] = [];
	for (let p = 0; p < nPages; p++) {
		const lines: string[] = [];
		let n = r.i16();
		while (n !== -1) {
			lines.push(r.ascii(n));
			n = r.i16();
		}
		pages.push(lines.join('\n'));
	}
	return pages;
}

export async function parseLevel3(input: Uint8Array): Promise<Level3Product> {
	const [start, siteId, wmoCode] = wmoHeader(input);
	if (wmoCode === 'NOUS') throw new Level3Error('free text message, not a product');
	let buf = input.subarray(start);
	// Products published via NWS comms may be zlib-wrapped *before* the inner WMO header; the
	// public Unidata bucket files are not, so fail loudly instead of guessing.
	if (
		buf.length > 2 &&
		buf[0] === 0x78 &&
		(buf[1] === 0x9c || buf[1] === 0xda || buf[1] === 0x01)
	) {
		throw new Level3Error('zlib-wrapped Level III file not supported');
	}
	if (buf.length < MSG_HEADER_SIZE + PDB_SIZE) throw new Level3Error('truncated product');

	// bzip2 covers everything after the 120-byte header+PDB.
	const bodyStart = MSG_HEADER_SIZE + PDB_SIZE;
	if (buf[bodyStart] === 0x42 && buf[bodyStart + 1] === 0x5a && buf[bodyStart + 2] === 0x68) {
		const inflated = await inflate(buf.subarray(bodyStart));
		const joined = new Uint8Array(bodyStart + inflated.length);
		joined.set(buf.subarray(0, bodyStart), 0);
		joined.set(inflated, bodyStart);
		buf = joined;
	}
	const r = new Reader(buf, 0);
	r.u16(); // message code
	r.u16(); // date
	r.i32(); // time
	r.u32(); // message length
	r.i16();
	r.i16();
	r.u16();
	if (r.i16() !== -1) throw new Level3Error('bad product description divider');
	const latDeg = r.i32() * 0.001;
	const lonDeg = r.i32() * 0.001;
	const heightFt = r.i16();
	const productCode = r.i16();
	r.pos += 2 + 2 + 2 + 2; // op mode, vcp, seq, vol num
	const volDate = r.i16();
	const volStart = r.i32();
	const genDate = r.i16();
	const genTime = r.i32();
	// Block offsets (half-words from the message header) sit at PDB bytes 90/94/98.
	const offs = new Reader(buf, MSG_HEADER_SIZE + 90);
	const symOff = offs.u32();
	const graphOff = offs.u32();
	const tabOff = offs.u32();

	return {
		siteId,
		latDeg,
		lonDeg,
		heightFt,
		productCode,
		volTimeMs: nexradTimeMs(volDate, volStart),
		genTimeMs: nexradTimeMs(genDate, genTime),
		symbology: symOff ? readSymbology(buf, 0, 2 * symOff) : [],
		graphicPages: graphOff ? readGraphic(buf, 0, 2 * graphOff) : [],
		tabularPages: tabOff ? readTabular(buf, 0, 2 * tabOff) : []
	};
}
