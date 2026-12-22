import { extend, promptV2 } from './v2.mjs';
import { miniPrompt } from '../../scripts/cotiMini.mjs';
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const v2 = process.argv.includes('--v2');
const out = v2 ? '.coti/mini-v2' : '.coti/mini';
const server = await createServer({
	configFile: false,
	envDir: false,
	server: { middlewareMode: true, hmr: false, watch: null },
	optimizeDeps: { noDiscovery: true }
});
try {
	const { corpus, corpusVersion, quotas } = await server.ssrLoadModule('/scripts/cotiCorpus.ts');
	const { parseDecision } = await server.ssrLoadModule('/src/lib/application/cotiModel.ts');
	const { interpretCoti } = await server.ssrLoadModule('/src/lib/application/cotiChat.ts');
	const groups = { train: [], validation: [], test: [] };
	const seen = new Set();
	const hash = (r) => createHash('sha256').update(r.id).digest('hex');
	for (const category of Object.keys(quotas)) {
		const rows = corpus
			.filter((r) => r.category === category && r.split === 'prompt')
			.sort((a, b) => hash(a).localeCompare(hash(b)));
		groups.validation.push(...rows.splice(0, Math.round(rows.length / 10)));
		groups.train.push(...rows);
	}
	groups.test = corpus.filter((r) => r.split === 'test');
	const originalSize = corpus.length;
	const { parseV2 } = await server.ssrLoadModule('/src/lib/application/cotiContext.ts');
	if (v2) extend(groups);
	const files = {};
	for (const [split, rows] of Object.entries(groups)) {
		files[split] =
			rows
				.map(({ id, category, input, expected }) => {
					const user = JSON.stringify(input);
					assert(!seen.has(user), id);
					seen.add(user);
					const target = { kind: expected.kind, date: '', from: '', text: '', ...expected };
					if (v2) parseV2(target);
					else assert.deepEqual(parseDecision(target), expected, id);
					return JSON.stringify({
						id,
						category,
						version: v2 ? corpusVersion + '-mini-v2' : corpusVersion,
						messages: [
							{
								role: 'system',
								content: v2 ? promptV2 : miniPrompt
							},
							{ role: 'user', content: user },
							{ role: 'assistant', content: JSON.stringify(target) }
						]
					});
				})
				.join('\n') + '\n';
		console.log(split, rows.length);
	}
	assert.equal(seen.size, Object.values(groups).flat().length);
	assert(seen.size >= originalSize);
	const local = groups.test.filter((r) => !r.input.block);
	const hits = local.filter(({ input, expected }) => {
		const a = interpretCoti(input.message, input.pendingDate);
		if (a.kind === 'ppi') a.target ??= 'first';
		return expected.kind === 'answer'
			? ['answer', 'explain', 'help', 'timeHelp', 'locationHelp', 'elevationHelp'].includes(a.kind)
			: isDeepStrictEqual(a, expected);
	});
	if (!v2) console.log('Local sin reformulaciones', hits.length, '/', local.length);
	mkdirSync(out, { recursive: true });
	for (const [name, data] of Object.entries(files))
		writeFileSync(out + '/' + name + '.jsonl', data);
} finally {
	await server.close();
}
