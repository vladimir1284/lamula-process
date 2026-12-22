import { readFileSync, appendFileSync } from 'node:fs';
import { miniRequest } from '../../scripts/cotiMini.mjs';
if ((await miniRequest('/health')).status !== 'ok') throw Error('Coti Mini no disponible');
const models = await miniRequest('/v1/models');
if (!models.data.some((m) => m.id === process.env.COTI_MINI_MODEL))
	throw Error('Modelo incorrecto');
console.log('Disponible', process.env.COTI_MINI_MODEL);
if (process.argv.includes('--health')) process.exit(0);
const rows = readFileSync('.coti/mini/test.jsonl', 'utf8')
	.trim()
	.split('\n')
	.map((s) => JSON.parse(s));
const file = '.coti/mini/oracle-' + Date.now() + '.jsonl';
console.log(file);
for (const [i, row] of rows.entries()) {
	const start = performance.now();
	const { choices, usage } = await miniRequest('/v1/chat/completions', row.messages.slice(0, 2));
	const { message, finish_reason } = choices[0];
	const result = {
		id: row.id,
		raw: message.content ?? '',
		ms: Math.round(performance.now() - start),
		finish_reason,
		usage
	};
	appendFileSync(file, JSON.stringify(result) + '\n');
	if (!i) console.log(result);
	if ((i + 1) % 20 === 0) console.log(i + 1, rows.length);
	if (!i && (!result.raw || finish_reason !== 'stop')) throw Error('Respuesta incompleta');
}
const { execFileSync } = await import('node:child_process');
execFileSync('python3', ['training/coti-mini/evaluate.py', file], { stdio: 'inherit' });
