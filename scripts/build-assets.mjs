import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { execSync, spawnSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const staticDir = path.join(rootDir, 'static');
const scratchDir = path.join(rootDir, '.temp_assets');

mkdirSync(staticDir, { recursive: true });
mkdirSync(scratchDir, { recursive: true });

console.log('Generating app icon variants and favicons from the LAMULA mark...');

// 1. Vector sources: the mark, the favicon (follows the browser tab's theme) and the app icon
// (solid background, because Android and iOS fill transparency with a color of their choosing).
const logoSvg = path.join(rootDir, 'logo.svg');
const appIconSvg = path.join(rootDir, 'assets/brand/app-icon.svg');
copyFileSync(logoSvg, path.join(staticDir, 'logo.svg'));
copyFileSync(path.join(rootDir, 'assets/brand/favicon.svg'), path.join(staticDir, 'favicon.svg'));

// 2. Write site.webmanifest (pure Node, never needs ImageMagick)
console.log('Writing site.webmanifest...');
const webManifest = {
	name: 'LAMULA Process',
	short_name: 'LAMULA',
	description:
		'Procesamiento y visualización de radar meteorológico (NEXRAD Level II, Rainbow5, Vesta .obs)',
	icons: [
		{
			src: '/android-chrome-192x192.png',
			sizes: '192x192',
			type: 'image/png'
		},
		{
			src: '/android-chrome-512x512.png',
			sizes: '512x512',
			type: 'image/png'
		},
		{
			src: '/favicon.svg',
			sizes: 'any',
			type: 'image/svg+xml'
		}
	],
	theme_color: '#141A2A',
	background_color: '#FFFFFF',
	display: 'standalone',
	orientation: 'any',
	start_url: '/'
};

writeFileSync(path.join(staticDir, 'site.webmanifest'), JSON.stringify(webManifest, null, 2));

// 3. Resolve ImageMagick. ImageMagick 7 dropped `convert` in favour of `magick`.
const convertBin = ['convert', 'magick'].find(
	(bin) => spawnSync(bin, ['-version'], { stdio: 'ignore' }).status === 0
);

// Every raster below is committed to the repo, so a machine without ImageMagick
// can install and build with the icons already in the checkout. Only fail when
// one is actually missing.
const rasterOutputs = [
	'favicon-16x16.png',
	'favicon-32x32.png',
	'favicon-48x48.png',
	'icon-192.png',
	'icon-512.png',
	'android-chrome-192x192.png',
	'android-chrome-512x512.png',
	'favicon.ico',
	'apple-touch-icon.png',
	'og-image.png'
];

if (!convertBin) {
	const missing = rasterOutputs.filter((name) => !existsSync(path.join(staticDir, name)));
	rmSync(scratchDir, { recursive: true, force: true });
	if (missing.length > 0) {
		console.error(
			`ImageMagick not found and these icons are missing: ${missing.join(', ')}.\n` +
				'Install ImageMagick (apt install imagemagick) and run this script again.'
		);
		process.exit(1);
	}
	console.warn('ImageMagick not found; keeping the icons already in static/.');
	process.exit(0);
}

// 4. Generate PNG variants using ImageMagick
const png = (src, size, name) => {
	console.log(`Generating ${name} (${size}x${size})...`);
	execSync(
		`${convertBin} -background none -density 384 "${src}" -resize ${size}x${size} "${path.join(staticDir, name)}"`
	);
};
for (const size of [16, 32, 48]) png(logoSvg, size, `favicon-${size}x${size}.png`);
for (const size of [192, 512]) {
	png(appIconSvg, size, `icon-${size}.png`);
	png(appIconSvg, size, `android-chrome-${size}x${size}.png`);
}
png(appIconSvg, 180, 'apple-touch-icon.png');

// 5. Generate multi-resolution ICO file (favicon.ico)
console.log('Generating favicon.ico...');
execSync(
	`${convertBin} "${path.join(staticDir, 'favicon-16x16.png')}" "${path.join(staticDir, 'favicon-32x32.png')}" "${path.join(staticDir, 'favicon-48x48.png')}" "${path.join(staticDir, 'favicon.ico')}"`
);

// 6. Generate Social OpenGraph Preview Card (og-image.png - 1200x630): white mark on ink
console.log('Generating og-image.png (1200x630)...');
const appIcon = readFileSync(appIconSvg, 'utf8');
const ogSvg = `
<svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
  <rect width="1200" height="630" fill="#141A2A"/>
  <g transform="translate(344, 59)">
    ${appIcon.slice(appIcon.indexOf('<g'), appIcon.indexOf('</svg>'))}
  </g>
</svg>
`;
const tempOgSvg = path.join(scratchDir, 'og-image.svg');
writeFileSync(tempOgSvg, ogSvg);
execSync(`${convertBin} -background none "${tempOgSvg}" "${path.join(staticDir, 'og-image.png')}"`);

// Cleanup temp folder
rmSync(scratchDir, { recursive: true, force: true });

console.log('All favicons and icon variants successfully generated!');
