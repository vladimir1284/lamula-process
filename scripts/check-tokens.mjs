// Design-system gate (ported from lamula-webviewer, D62): no raw Tailwind palette class, no stray
// hex, and no `lm-*` utility that does not exist in layout.css. Chrome colors come from the lm-*
// tokens; a raw color breaks nothing today and shows up months later when a theme stops matching.
//
// Only .svelte files are scanned: map layers and palettes live in .ts and paint DATA, whose colors
// do not depend on the UI theme. Silence one line with a `tokens-ignore` comment, or list the
// file below with its reason.
import { readdirSync, readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(rootDir, 'src');

const ALLOW = new Map([
	['lib/viewer/PpiMap.svelte', 'OpenLayers cut/azimuth guides drawn over the map'],
	['lib/viewer/CrossSectionPanel.svelte', 'A/B endpoint markers, same colors as PpiMap'],
	['lib/viewer/SiteLocationEditor.svelte', 'OpenLayers site marker drawn over the map'],
	['lib/aws-explorer/RadarSiteMap.svelte', 'OpenLayers site markers drawn over the map'],
	['routes/+layout.svelte', '<meta name="theme-color"> cannot read CSS variables']
]);

const PREFIX =
	'(?:bg|text|border|ring|divide|placeholder|from|via|to|fill|stroke|accent|outline|shadow|caret|decoration)';
const RAW_CLASS = new RegExp(
	`\\b${PREFIX}-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\\d{2,3}\\b`,
	'g'
);
const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g;
const LM_CLASS = new RegExp(`\\b(?:${PREFIX}|rounded(?:-[a-z]{1,2})?)-(lm-[a-z-]+)`, 'g');

const theme = readFileSync(path.join(srcDir, 'routes/layout.css'), 'utf8');
const known = new Set(
	[...theme.matchAll(/--(?:color|text|radius|shadow)-(lm-[a-z-]+?)(?:--[a-z-]+)?:/g)].map(
		(m) => m[1]
	)
);

const files = readdirSync(srcDir, { recursive: true })
	.map((f) => f.split(path.sep).join('/'))
	.filter((f) => f.endsWith('.svelte'));
const findings = [];
for (const file of files) {
	const lines = readFileSync(path.join(srcDir, file), 'utf8').split('\n');
	lines.forEach((line, i) => {
		if (line.includes('tokens-ignore')) return;
		const report = (kind, text) => findings.push(`src/${file}:${i + 1}  ${kind}  ${text}`);
		for (const m of line.matchAll(LM_CLASS)) if (!known.has(m[1])) report('unknown token', m[0]);
		if (ALLOW.has(file) || /^\s*(\/\/|\*|<!--)/.test(line)) return;
		for (const m of line.match(RAW_CLASS) ?? []) report('raw class', m);
		for (const m of line.match(HEX) ?? []) report('stray hex', m);
	});
}

if (findings.length > 0) {
	console.error('check-tokens: colors outside the design system (docs/sistema-diseno.md):\n');
	console.error(findings.join('\n'));
	process.exit(1);
}
console.log(`check-tokens: ${files.length} components clean (${ALLOW.size} allowlisted)`);
