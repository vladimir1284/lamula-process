import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { containsLocation } from '../src/lib/application/cotiModel';
import { version } from '../src/lib/application/cotiPrompt';

export function openHistory(directory = join(homedir(), '.local', 'state', 'lamula-process')) {
	mkdirSync(directory, { recursive: true, mode: 0o700 });
	const db = new DatabaseSync(join(directory, 'coti.sqlite'));
	db.exec(`CREATE TABLE IF NOT EXISTS events(
session TEXT NOT NULL, seq INTEGER NOT NULL, at TEXT DEFAULT CURRENT_TIMESTAMP,
mode TEXT, role TEXT, text TEXT, version TEXT, PRIMARY KEY(session,seq))`);
	db.exec(`CREATE TABLE IF NOT EXISTS ratings(
 session TEXT NOT NULL, seq INTEGER NOT NULL, rating TEXT NOT NULL CHECK(rating IN ('helpful','unhelpful')),
 PRIMARY KEY(session,seq), FOREIGN KEY(session,seq) REFERENCES events(session,seq))`);
	return db;
}

export function recordEvent(db: DatabaseSync, event: Record<string, unknown>) {
	const { session, seq, mode, role, text } = event;
	if (
		typeof session !== 'string' ||
		!/^[a-f0-9-]{36}$/.test(session) ||
		typeof seq !== 'number' ||
		!Number.isSafeInteger(seq) ||
		seq < 1 ||
		seq > 10000 ||
		(mode !== 'local' && mode !== 'openrouter' && mode !== 'mini') ||
		(role !== 'user' && role !== 'coti' && role !== 'event') ||
		typeof text !== 'string' ||
		!text.trim() ||
		text.length > 2000
	)
		throw Error('event');
	const sensitive =
		containsLocation(text) ||
		/sk-or-|Bearer\s|password|contrase[ñn]a|api[_ -]?key|https?:\/\/|\S+@\S+|(?:^|\s)(?:\/|[A-Z]:\\)\S+/i.test(
			text
		);
	db.prepare(
		'INSERT OR IGNORE INTO events(session,seq,mode,role,text,version) VALUES(?,?,?,?,?,?)'
	).run(
		session,
		seq,
		mode,
		role,
		sensitive ? '[redacted]' : text,
		mode === 'mini' ? 'mini-v1' : version
	);
}

// One current rating per user request, independent of reviewer annotations.
export function rateTurn(db: DatabaseSync, input: Record<string, unknown>) {
	const { session, seq, rating } = input;
	if (
		typeof session !== 'string' ||
		!/^[a-f0-9-]{36}$/.test(session) ||
		typeof seq !== 'number' ||
		!Number.isSafeInteger(seq) ||
		seq < 1 ||
		seq > 10000 ||
		Object.keys(input).length !== 4 ||
		(rating !== null && rating !== 'helpful' && rating !== 'unhelpful') ||
		!db.prepare("SELECT 1 FROM events WHERE session=? AND seq=? AND role='user'").get(session, seq)
	)
		throw Error('rating');
	if (rating === null)
		db.prepare('DELETE FROM ratings WHERE session=? AND seq=?').run(session, seq);
	else
		db.prepare(
			'INSERT INTO ratings(session,seq,rating) VALUES(?,?,?) ON CONFLICT(session,seq) DO UPDATE SET rating=excluded.rating'
		).run(session, seq, rating);
}
