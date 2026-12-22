import { cotiServer } from './scripts/cotiServer';
import { version } from './src/lib/application/cotiPrompt';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';

export default defineConfig({
	// First build-time constants in this repo. `buildId` is only useful if it ships in the same
	// commit as the field that reports it (in lamula-webviewer it sat at 'dev' for months because
	// the two were split). `PUBLIC_FEEDBACK_API` empty = the feedback feature is off, which is the
	// default in development. Not `$env/static/public`: with adapter-static and no server routes
	// this repo doesn't use SvelteKit's env machinery, and one value doesn't justify adopting it.
	define: {
		'import.meta.env.COTI_PREVIEW': JSON.stringify(
			process.env.COTI_PREVIEW === '1' && process.env.COTI_PROVIDER === 'mini'
		),
		'import.meta.env.COTI_MODEL': JSON.stringify(
			process.env.COTI_PROVIDER === 'mini'
				? 'Coti Mini v1'
				: process.env.OPENROUTER_API_KEY
					? 'OpenRouter · :free · ' + version
					: ''
		),
		__BUILD_ID__: JSON.stringify(process.env.GIT_SHA ?? 'dev'),
		__FEEDBACK_API__: JSON.stringify(process.env.PUBLIC_FEEDBACK_API ?? '')
	},
	server: {
		allowedHosts: true
	},
	plugins: [
		cotiServer(),
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter({ fallback: 'index.html' })
		})
	],
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				resolve: { conditions: ['browser'] },
				test: {
					name: 'coti-dom',
					environment: 'happy-dom',
					include: ['src/lib/application/**/*.svelte.spec.ts']
				}
			},
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
