import { createServer } from 'vite';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';

const server = await createServer({
	configFile: false,
	envDir: false,
	server: { middlewareMode: true, hmr: false, watch: null },
	optimizeDeps: { noDiscovery: true }
});
try {
	const { corpus, corpusVersion, quotas } = await server.ssrLoadModule('/scripts/cotiCorpus.ts');
	const { version } = await server.ssrLoadModule('/src/lib/application/cotiPrompt.ts');
	const { infer, candidates, OpenRouterLimit } =
		await server.ssrLoadModule('/scripts/cotiServer.ts');
	const { parseDecision } = await server.ssrLoadModule('/src/lib/application/cotiModel.ts');
	const { interpretCoti } = await server.ssrLoadModule('/src/lib/application/cotiChat.ts');
	const live = process.argv.includes('--live');
	const key = process.env.OPENROUTER_API_KEY;
	if (live && !key) throw Error('Falta OPENROUTER_API_KEY');
	const limit = Number(process.env.COTI_LIMIT ?? 9);
	if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw Error('COTI_LIMIT: 1..200');
	const dir = '.coti';
	mkdirSync(dir, { recursive: true });
	const db = new DatabaseSync(dir + '/corpus.sqlite');
	try {
		db.exec(`CREATE TABLE IF NOT EXISTS samples(corpus TEXT,id TEXT,category TEXT,split TEXT,input TEXT,expected TEXT,PRIMARY KEY(corpus,id));
 CREATE TABLE IF NOT EXISTS scores(run INTEGER,model TEXT,prompt TEXT,corpus TEXT,id TEXT,pass INTEGER,actual TEXT,PRIMARY KEY(run,model,id));`);
		const insert = db.prepare('INSERT OR IGNORE INTO samples VALUES(?,?,?,?,?,?)');
		const check = db.prepare('SELECT input,expected FROM samples WHERE corpus=? AND id=?');
		db.exec('BEGIN');
		for (const row of corpus) {
			const input = JSON.stringify(row.input),
				expected = JSON.stringify(row.expected);
			insert.run(corpusVersion, row.id, row.category, row.split, input, expected);
			const saved = check.get(corpusVersion, row.id);
			if (saved.input !== input || saved.expected !== expected)
				throw Error('Cambio de corpus sin actualizar corpusVersion: ' + row.id);
		}
		db.exec('COMMIT');
		const run = Date.now();
		const previous = db.prepare(
			'SELECT pass,prompt FROM scores WHERE corpus=? AND model=? AND id=? AND run<? AND pass IS NOT NULL ORDER BY run DESC LIMIT 1'
		);
		const save = db.prepare('INSERT INTO scores VALUES(?,?,?,?,?,?,?)');
		const tests = corpus.filter((r) => r.split === 'test');
		const groups = Object.keys(quotas).map((c) => tests.filter((r) => r.category === c));
		const balanced = Array.from({ length: Math.max(...groups.map((g) => g.length)) }, (_, i) =>
			groups.map((g) => g[i]).filter(Boolean)
		).flat();
		console.log(
			version,
			'· corpus',
			corpusVersion,
			'·',
			corpus.length,
			'casos ·',
			tests.length,
			'reservados · .coti/corpus.sqlite'
		);
		for (const model of live ? candidates : ['local']) {
			const batch = live ? balanced.slice(0, limit) : tests.filter((r) => !r.input.block);
			let passed = 0,
				errors = 0,
				attempted = 0,
				unknown = 0;
			const regressions = [];
			const counts = {};
			for (const { input, expected, id, category } of batch) {
				let actual, pass;
				attempted++;
				try {
					if (live) {
						const raw = await infer(input, key, fetch, [model]);
						actual = parseDecision(raw);
					} else {
						actual = interpretCoti(input.message, input.pendingDate);
						if (
							['explain', 'help', 'timeHelp', 'locationHelp', 'elevationHelp'].includes(actual.kind)
						)
							actual = { kind: 'answer' };
						if (actual.kind === 'unknown') unknown++;
						if (actual.kind === 'ppi' && !actual.target) actual.target = 'first';
					}
					pass = Number(
						expected.kind === 'answer'
							? actual.kind === 'answer'
							: isDeepStrictEqual(expected, actual)
					);
				} catch (e) {
					const reason = e instanceof OpenRouterLimit ? '429' : String(e.message);
					if (!live) throw e;
					if (['invalid', 'repair', 'response'].includes(reason) || e instanceof SyntaxError) {
						actual = 'invalid';
						pass = 0;
					} else {
						errors++;
						console.warn(model, id, reason);
						save.run(run, model, version, corpusVersion, id, null, 'unavailable');
						break;
					}
				}
				const before = previous.get(corpusVersion, model, id, run);
				if (before?.pass === 1 && !pass) regressions.push(id + ' (' + before.prompt + ')');
				save.run(run, model, version, corpusVersion, id, pass, JSON.stringify(actual));
				passed += pass;
				const pair = (counts[category] ??= [0, 0]);
				pair[0] += pass;
				pair[1]++;
				if (live && attempted < batch.length) await sleep(3200);
			}
			const n = attempted - errors;
			if (!live) console.log('Sin interpretar:', unknown);
			console.log(
				model,
				n ? passed + '/' + n + ' (' + ((100 * passed) / n).toFixed(1) + '%)' : 'sin resultados',
				Object.entries(counts)
					.map(([k, v]) => k + ' ' + v.join('/'))
					.join(' · ')
			);
			if (errors) {
				console.log('Evaluación incompleta, sin puntuar:', batch.length - n);
				process.exitCode = 2;
				if (!n) break;
			}
			if (regressions.length) {
				console.error('Regresiones:', regressions.join(', '));
				process.exitCode = 1;
			}
		}
	} finally {
		db.close();
	}
} finally {
	await server.close();
}
