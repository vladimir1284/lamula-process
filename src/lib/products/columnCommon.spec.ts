import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import type { Scan } from '$lib/domain/types';
import { makeScan } from '$lib/render/scanFixtures';
import { rayCentersDeg } from '$lib/render/scanSample';
import { parseNexradL2 } from '$lib/parsers/nexrad-l2/parse';
import { observationChannels } from '$lib/pipeline/select';
import { alignRays } from './columnCommon';
import { computeAccumulate } from './accumulate';
import { computeCappi } from './cappi';
import { computeMaxs } from './maxs';
import { computeTops } from './tops';
import { computeVil } from './vil';

function rotated(scan: Scan, deg: number): Scan {
	return {
		...scan,
		rayStartAnglesDeg: scan.rayStartAnglesDeg.map((a) => a + deg),
		rayStopAnglesDeg: scan.rayStopAnglesDeg.map((a) => a + deg)
	};
}

function gap(a: number, b: number) {
	const d = Math.abs(a - b) % 360;
	return Math.min(d, 360 - d);
}

describe('alignRays', () => {
	it('maps identical layouts one to one', () => {
		const s = makeScan({ numRays: 8 });
		expect([...alignRays(s, makeScan({ numRays: 8 }))!]).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
	});

	it('follows azimuth when the sweep starts elsewhere, across north', () => {
		const s = makeScan({ numRays: 4 });
		expect([...alignRays(s, rotated(s, 90))!]).toEqual([3, 0, 1, 2]);
		expect([...alignRays(s, rotated(s, -10))!]).toEqual([0, 1, 2, 3]);
	});

	it('leaves directions outside a sector unmatched', () => {
		const full = makeScan({ numRays: 360 });
		const sector: Scan = {
			...full,
			numRays: 10,
			rayStartAnglesDeg: full.rayStartAnglesDeg.slice(20, 30),
			rayStopAnglesDeg: full.rayStopAnglesDeg.slice(20, 30)
		};
		const rays = alignRays(full, sector)!;
		expect([rays[20], rays[29]]).toEqual([0, 9]);
		expect([rays[10], rays[40], rays[200]]).toEqual([-1, -1, -1]);
	});
});

describe('column products on a real NEXRAD volume', () => {
	it('uses every tilt and matches rays by azimuth', async () => {
		const file = 'test-fixtures/observations/nexrad-l2/KBYX20260726_113948_V06';
		const obs = await parseNexradL2(new Uint8Array(readFileSync(file)));
		const scans = observationChannels(obs).find((r) => r.channel.moment === 'dBZ')!.channel.scans;
		expect(new Set(scans.map((s) => s.numRays))).toEqual(new Set([360, 720]));

		const ref = scans.find((s) => s.numRays === 720)!;
		const refAz = rayCentersDeg(ref);
		let worst = 0;
		for (const s of scans) {
			const az = rayCentersDeg(s);
			alignRays(ref, s)!.forEach((ray, a) => {
				if (ray >= 0) worst = Math.max(worst, gap(refAz[a], az[ray]));
			});
		}
		expect(worst).toBeLessThan(1.01);

		const band = { beamWidthDeg: 1, bottomM: 0, topM: 20_000 };
		const maxs = computeMaxs(scans, band);
		expect(maxs.columnMax.skipped).toBe(0);
		expect(computeTops(scans, { ...band, minValue: 18 }).skipped).toBe(0);
		expect(computeVil(scans, band).skipped).toBe(0);
		expect(computeCappi(scans, { ...band, moment: 'dBZ' }).skipped).toBe(0);
		expect(computeAccumulate([{ timeMs: 0, scans }], band).skipped).toBe(0);
	}, 60_000);
});
