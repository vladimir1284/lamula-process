import { listVolumeScans, type VolumeScan } from '../aws-explorer/nexradS3';

interface BatchRequest {
	site: string;
	localDate: string;
	timeZone: string;
	signal?: AbortSignal;
	from: string;
	limit: number;
	latest?: boolean;
}

/** List candidates only. Pass already selected S3 keys to continue the same search. */
export async function planNexradBatch(
	{ site, localDate, timeZone, from, limit, latest, signal }: BatchRequest,
	excluded: ReadonlySet<string> = new Set(),
	list = listVolumeScans
) {
	const midnight = Date.parse(localDate + 'T00:00:00Z');
	if (
		!/^\d{4}-\d{2}-\d{2}$/.test(localDate) ||
		!Number.isFinite(midnight) ||
		new Date(midnight).toISOString().slice(0, 10) !== localDate ||
		!/^([01]\d|2[0-3]):[0-5]\d$/.test(from) ||
		!Number.isSafeInteger(limit) ||
		limit < 1 ||
		!timeZone ||
		!/^[A-Z0-9]{4}$/.test(site)
	) {
		throw new RangeError('Invalid NEXRAD batch request');
	}
	const clock = new Intl.DateTimeFormat('en-US', {
		timeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23'
	});
	function localTime(date: Date) {
		const parts = Object.fromEntries(clock.formatToParts(date).map((p) => [p.type, p.value]));
		return {
			date: [parts.year, parts.month, parts.day].join('-'),
			time: [parts.hour, parts.minute].join(':')
		};
	}

	// Check adjacent UTC days against the radar clock, including DST transitions.
	const dayMs = 86_400_000;
	const days = [-1, 0, 1]
		.map((offset) => midnight + offset * dayMs)
		.filter(
			(start) =>
				localTime(new Date(start)).date <= localDate &&
				localTime(new Date(start + dayMs - 1)).date >= localDate
		);
	const results = await Promise.all(
		days.map((start) => {
			const d = new Date(start);
			return list(
				site,
				{
					year: d.getUTCFullYear(),
					month: d.getUTCMonth() + 1,
					day: d.getUTCDate()
				},
				signal
			);
		})
	);
	const candidates = new Map<string, VolumeScan>();
	for (const scan of results.flat()) {
		const local = localTime(scan.timestamp);
		if (local.date === localDate && local.time >= from && !excluded.has(scan.key)) {
			candidates.set(scan.key, scan);
		}
	}
	const ordered = [...candidates.values()].sort(
		(a, b) => a.timestamp.getTime() - b.timestamp.getTime()
	);
	return {
		available: ordered.length,
		scans: latest ? ordered.slice(-limit) : ordered.slice(0, limit)
	};
}
