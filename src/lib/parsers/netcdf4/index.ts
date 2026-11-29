/**
 * Minimal netCDF-4 (HDF5 container) reader for public satellite products (GOES GLM, later ABI --
 * issues #3/#4). Wraps `jsfive` (pure-JS, read-only HDF5), which is loaded lazily with a dynamic
 * import so it never weighs on the initial bundle: only sessions that turn an external layer on
 * pay for it.
 *
 * Variables come back decoded the way netCDF clients do: `_Unsigned` reinterpretation, then
 * `_FillValue` -> NaN, then `scale_factor`/`add_offset`.
 */

export interface Netcdf4Variable {
	shape: number[];
	attrs: Record<string, unknown>;
	/** Decoded values as float64, NaN where the file marks fill. */
	values: Float64Array;
}

export interface Netcdf4File {
	has(name: string): boolean;
	/**
	 * `fallbackAttrs` fill in attributes the file did not yield: jsfive silently returns `{}` for
	 * some variables' attributes (seen on real GOES GLM files), and without `_Unsigned`/
	 * `scale_factor`/`add_offset` packed values decode to garbage. File attributes win when present.
	 */
	variable(name: string, fallbackAttrs?: Record<string, unknown>): Netcdf4Variable | null;
	/** First element of a scalar/1-element variable, decoded. NaN when absent. */
	scalar(name: string): number;
}

interface Hdf5Dataset {
	shape: number[];
	dtype: unknown;
	attrs: Record<string, unknown>;
	value: ArrayLike<number | bigint>;
}
interface Hdf5File {
	keys: string[];
	get(name: string): Hdf5Dataset | null;
}

function attrNumber(attrs: Record<string, unknown>, key: string): number | undefined {
	const v = attrs[key];
	const n = Array.isArray(v) ? v[0] : v;
	return typeof n === 'number' ? n : undefined;
}

/** Unsigned width mask for integer dtype strings like '<i2'; undefined for floats/other. */
function intBytes(dtype: unknown): number | undefined {
	if (typeof dtype !== 'string') return undefined;
	const m = /^[<>|=]?[iu](\d)$/.exec(dtype);
	return m ? Number(m[1]) : undefined;
}

/** Pure decode step, exported for tests. */
export function decodeValues(
	raw: ArrayLike<number | bigint>,
	dtype: unknown,
	attrs: Record<string, unknown>
): Float64Array {
	const out = new Float64Array(raw.length);
	const unsigned = String(attrs['_Unsigned']).toLowerCase() === 'true';
	const bytes = intBytes(dtype);
	const fill = attrNumber(attrs, '_FillValue');
	const scale = attrNumber(attrs, 'scale_factor') ?? 1;
	const offset = attrNumber(attrs, 'add_offset') ?? 0;
	const mod = unsigned && bytes ? 2 ** (8 * bytes) : 0;
	for (let i = 0; i < raw.length; i++) {
		let v = Number(raw[i]);
		if (fill !== undefined && v === fill) {
			out[i] = NaN;
			continue;
		}
		if (mod && v < 0) v += mod;
		out[i] = v * scale + offset;
	}
	return out;
}

export async function openNetcdf4(bytes: Uint8Array): Promise<Netcdf4File> {
	const jsfive = await import('jsfive');
	const buf = new Uint8Array(bytes).buffer; // detached copy, plain ArrayBuffer
	const file = new jsfive.File(buf) as unknown as Hdf5File;
	const variable = (
		name: string,
		fallbackAttrs?: Record<string, unknown>
	): Netcdf4Variable | null => {
		if (!file.keys.includes(name)) return null;
		const ds = file.get(name);
		if (!ds || ds.value === undefined || ds.value === null) return null;
		const attrs = { ...fallbackAttrs, ...ds.attrs };
		return { shape: ds.shape, attrs, values: decodeValues(ds.value, ds.dtype, attrs) };
	};
	return {
		has: (name) => file.keys.includes(name),
		variable,
		scalar: (name) => variable(name)?.values[0] ?? NaN
	};
}
