import type { RadarSite } from '../domain/types';
import knownSites from '../platform/known-sites.json';
import { siteKey, type SiteDataStore } from '../platform/siteData';

export function validCoordinates(site: Pick<RadarSite, 'lat' | 'lon'> | undefined) {
	return (
		!!site &&
		typeof site.lat === 'number' &&
		Math.abs(site.lat) <= 90 &&
		typeof site.lon === 'number' &&
		Math.abs(site.lon) <= 180
	);
}

export function cotiLocation(site: RadarSite, saved: SiteDataStore) {
	const key = siteKey(site);
	if (validCoordinates(site)) return { kind: 'embedded', key, location: site } as const;
	if (!key) return { kind: 'noKey', key } as const;
	const location = Object.hasOwn(saved, key) ? saved[key] : undefined;
	if (location && validCoordinates(location)) return { kind: 'saved', key, location } as const;
	if (
		!location &&
		Object.hasOwn(knownSites, key) &&
		validCoordinates((knownSites as SiteDataStore)[key])
	)
		return { kind: 'catalog', key } as const;
	return { kind: 'editor', key } as const;
}
