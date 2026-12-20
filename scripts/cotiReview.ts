import type { DatabaseSync } from 'node:sqlite';
import { interpretCoti } from '../src/lib/application/cotiChat';
import { validPpi } from '../src/lib/application/cotiTarget';
import { isDeepStrictEqual } from 'node:util';

function date(value: unknown) {
	return (
		typeof value === 'string' &&
		/^\d{4}-\d{2}-\d{2}$/.test(value) &&
		Number.isFinite(Date.parse(value)) &&
		new Date(value).toISOString().startsWith(value)
	);
}
function validate(sample: Record<string, unknown>) {
	const { message, pending, day, expected } = sample;
	if (
		typeof message !== 'string' ||
		!message.trim() ||
		message.length > 400 ||
		(pending !== '' && !date(pending)) ||
		!date(day) ||
		!expected ||
		typeof expected !== 'object'
	)
		throw Error('input');
	const result = expected as Record<string, unknown>;
	const keys = Object.keys(result).length;
	if (result.kind === 'ppi' && validPpi(result)) return;
	if (result.kind === 'askTime' && date(result.date) && keys === 2) return;
	if (
		result.kind === 'load' &&
		date(result.date) &&
		typeof result.from === 'string' &&
		/^([01]\d|2[0-3]):[0-5]\d$/.test(result.from) &&
		keys === 3
	)
		return;
	if (
		keys === 1 &&
		typeof result.kind === 'string' &&
		[
			'unknown',
			'help',
			'next',
			'reset',
			'list',
			'explain',
			'timeHelp',
			'locationHelp',
			'elevationHelp'
		].includes(result.kind)
	)
		return;
	throw Error('expected');
}

export function review(db: DatabaseSync, input: Record<string, unknown>) {
	db.exec(`CREATE TABLE IF NOT EXISTS reviews(
 session TEXT NOT NULL,seq INTEGER NOT NULL,note TEXT NOT NULL,sample TEXT,
 PRIMARY KEY(session,seq),FOREIGN KEY(session,seq) REFERENCES events(session,seq))`);
	const { op, session, seq, note, sample } = input;
	if (op === 'list')
		return db
			.prepare(
				`SELECT e.session,max(e.at) AS last,count(r.seq) AS flags,count(r.sample) AS tests,
count(CASE WHEN v.rating='helpful' THEN 1 END) AS helpful,
count(CASE WHEN v.rating='unhelpful' THEN 1 END) AS unhelpful,
sum(e.text='unknown' AND e.role='event') as unknowns,
(select text from events t where t.session=e.session and role='user' order by seq limit 1) AS title
FROM events e LEFT JOIN reviews r USING(session,seq) LEFT JOIN ratings v USING(session,seq) GROUP BY e.session HAVING title IS NOT NULL ORDER BY last DESC`
			)
			.all();
	if (op === 'run')
		return db
			.prepare('SELECT session,seq,sample FROM reviews WHERE sample IS NOT NULL')
			.all()
			.map((row) => {
				const { message, pending, day, expected } = JSON.parse(String(row.sample));
				const actual = interpretCoti(message, pending, new Date(day + 'T17:00:00Z'));
				return {
					session: row.session,
					seq: row.seq,
					actual,
					expected,
					pass: isDeepStrictEqual(actual, expected)
				};
			});
	if (typeof session !== 'string') throw Error('session');
	if (op === 'read')
		return db
			.prepare(
				'SELECT e.*,v.rating,r.note,r.sample FROM events e LEFT JOIN reviews r USING(session,seq) LEFT JOIN ratings v USING(session,seq) WHERE e.session=? ORDER BY e.seq'
			)
			.all(session);
	if (!Number.isSafeInteger(seq) || typeof seq !== 'number') throw Error('seq');
	if (op === 'unflag') {
		db.prepare('DELETE FROM reviews WHERE session=? AND seq=?').run(session, seq);
		return true;
	}
	if (
		op !== 'save' ||
		typeof note !== 'string' ||
		note.length > 600 ||
		!db.prepare("SELECT 1 FROM events WHERE session=? AND seq=? AND role!='user'").get(session, seq)
	)
		throw Error('event');
	if (sample) {
		if (typeof sample !== 'object' || Object.keys(sample).length !== 4) throw Error('sample');
		validate(sample as Record<string, unknown>);
	}
	db.prepare(
		'INSERT INTO reviews VALUES(?,?,?,?) ON CONFLICT(session,seq) DO UPDATE SET note=excluded.note,sample=excluded.sample'
	).run(session, seq, note, sample ? JSON.stringify(sample) : null);
	return true;
}
