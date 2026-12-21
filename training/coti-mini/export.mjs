import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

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
	const files = {};
	for (const [split, rows] of Object.entries(groups)) {
		files[split] =
			rows
				.map(({ id, category, input, expected }) => {
					const user = JSON.stringify(input);
					assert(!seen.has(user), id);
					seen.add(user);
					const target = { kind: expected.kind, date: '', from: '', text: '', ...expected };
					assert.deepEqual(parseDecision(target), expected, id);
					return JSON.stringify({
						id,
						category,
						version: corpusVersion,
						messages: [
							{
								role: 'system',
								content:
									'Sos Coti. Devolvé solo JSON con kind (load, askTime, next, list, reset, ppi o answer), date, from y text. Usá cadenas vacías para campos sin uso. Para ppi agregá target (first, second, last, active, forward o back) y, si corresponde, product (dBZ o V) y elevation numérica. Usá pendingDate como fecha pendiente y respetá block.available. Ante pedidos ambiguos o incompatibles respondé con answer y text sin proponer acciones.'
							},
							{ role: 'user', content: user },
							{ role: 'assistant', content: JSON.stringify(target) }
						]
					});
				})
				.join('\n') + '\n';
		console.log(split, rows.length);
	}
	assert.equal(seen.size, corpus.length);
	const local = groups.test.filter((r) => !r.input.block);
	const hits = local.filter(({ input, expected }) => {
		const a = interpretCoti(input.message, input.pendingDate);
		if (a.kind === 'ppi') a.target ??= 'first';
		return expected.kind === 'answer'
			? ['answer', 'explain', 'help', 'timeHelp', 'locationHelp', 'elevationHelp'].includes(a.kind)
			: isDeepStrictEqual(a, expected);
	});
	console.log('Local sin reformulaciones', hits.length, '/', local.length);
	mkdirSync('.coti/mini', { recursive: true });
	for (const [name, data] of Object.entries(files))
		writeFileSync('.coti/mini/' + name + '.jsonl', data);
} finally {
	await server.close();
}
