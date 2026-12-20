import { DatabaseSync } from 'node:sqlite';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
const file = join(homedir(), '.local', 'state', 'lamula-process', 'coti.sqlite');
if (!existsSync(file)) {
	console.log('No hay conversaciones guardadas.');
	process.exit(0);
}
const db = new DatabaseSync(file, { readOnly: true });
const id = process.argv[2];
const rows = id
	? db
			.prepare('SELECT seq, at, mode, role, text, version FROM events WHERE session=? ORDER BY seq')
			.all(id)
	: db
			.prepare(
				'SELECT session, max(at) AS last, count(*) AS events FROM events GROUP BY session ORDER BY last DESC LIMIT 100'
			)
			.all();
for (const row of rows) console.log(JSON.stringify(row));
db.close();
