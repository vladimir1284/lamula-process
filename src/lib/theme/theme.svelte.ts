import type { ThemeMode } from '$lib/platform';

export function resolveDark(mode: ThemeMode, systemDark: boolean): boolean {
	return mode === 'dark' || (mode === 'system' && systemDark);
}

/** Resolved theme. Canvas code reads `theme.dark` inside an `$effect` to repaint on change; DOM
 * code does not need it, since every `lm-*` utility follows the `.dark` class by itself. */
export const theme = $state({ dark: false });

/** Applies `mode` to <html> and, in 'system' mode, follows the OS live. Returns the cleanup. */
export function applyTheme(mode: ThemeMode): () => void {
	const mq = window.matchMedia('(prefers-color-scheme: dark)');
	const apply = () => {
		const dark = resolveDark(mode, mq.matches);
		// Class first: effects that depend on `theme.dark` read the CSS variables it switches.
		document.documentElement.classList.toggle('dark', dark);
		theme.dark = dark;
	};
	apply();
	if (mode !== 'system') return () => {};
	mq.addEventListener('change', apply);
	return () => mq.removeEventListener('change', apply);
}

/** A `--lm-*` color token as a canvas-ready color string. */
export function tokenColor(name: string, alpha = 1): string {
	const triplet = getComputedStyle(document.documentElement)
		.getPropertyValue(`--lm-${name}`)
		.trim();
	return `rgb(${triplet || '128 128 128'} / ${alpha})`;
}
