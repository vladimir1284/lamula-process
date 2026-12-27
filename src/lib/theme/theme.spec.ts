import { readFileSync } from 'fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveDark } from './theme.svelte';

describe('resolveDark', () => {
	it.each([
		['dark', false, true],
		['light', true, false],
		['system', true, true],
		['system', false, false]
	] as const)('%s with system dark=%s gives %s', (mode, systemDark, expected) => {
		expect(resolveDark(mode, systemDark)).toBe(expected);
	});
});

// The boot script in app.html duplicates resolveDark because it runs before any module loads.
// This runs the real script, so the two cannot drift apart unnoticed.
describe('app.html boot script', () => {
	const html = readFileSync('src/app.html', 'utf8');
	const script = html.match(/<script>([\s\S]*?)<\/script>/)![1];
	afterEach(() => vi.unstubAllGlobals());

	function boot(stored: string | null, systemDark: boolean): boolean {
		let dark = false;
		vi.stubGlobal('localStorage', { getItem: () => stored });
		vi.stubGlobal('matchMedia', () => ({ matches: systemDark }));
		vi.stubGlobal('document', {
			documentElement: { classList: { toggle: (_: string, on: boolean) => (dark = on) } }
		});
		new Function(script)();
		return dark;
	}

	it.each(['dark', 'light', 'system'] as const)('matches resolveDark for %s', (mode) => {
		for (const systemDark of [true, false]) {
			expect(boot(JSON.stringify({ themeMode: mode }), systemDark)).toBe(
				resolveDark(mode, systemDark)
			);
		}
	});

	it('follows the system when nothing valid is stored', () => {
		for (const stored of [null, '{broken', '{}', '{"themeMode":"x"}']) {
			expect(boot(stored, true)).toBe(true);
			expect(boot(stored, false)).toBe(false);
		}
	});
});
