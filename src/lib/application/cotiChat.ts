import { batchPolicy } from './cotiTools';
import type { Ppi } from './cotiTarget';
const months =
	'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(
		' '
	);

function readDate(value: string) {
	const parts = /^(\d{1,2}) de ([a-z]+) de (\d{4})$/.exec(value);
	const date = parts
		? [
				parts[3],
				String(months.indexOf(parts[2]) + 1).padStart(2, '0'),
				parts[1].padStart(2, '0')
			].join('-')
		: value;
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
	const parsed = new Date(date);
	if (Number.isFinite(+parsed) && parsed.toISOString().startsWith(date)) return date;
}

export function resolveCotiDate(input: string, now = new Date()) {
	return input.replace(/\b(hoy|ayer|anteayer|antier)\b/gi, (word) => {
		const day = new Intl.DateTimeFormat('sv-SE', {
			timeZone: batchPolicy.timeZone,
			year: 'numeric',
			month: '2-digit',
			day: '2-digit'
		}).format(now);
		// Subtract calendar days after converting to Key West time, including DST changes.
		const date = new Date(day + 'T00:00:00Z');
		const offset = { hoy: 0, ayer: 1, anteayer: 2, antier: 2 }[word.toLowerCase()]!;
		date.setUTCDate(date.getUTCDate() - offset);
		return date.toISOString().slice(0, 10);
	});
}

export function interpretCoti(
	input: string,
	pendingDate = '',
	now = new Date(),
	pendingLimit?: number
) {
	const text = resolveCotiDate(input, now)
		.toLowerCase()
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		// i18n-ignore Input punctuation, never rendered.
		.replace(/^[¿¡]|[?!.]$/g, '')
		.replace(/,(?=\s)/g, '')
		.replace(/(\d),(?=\d)/g, '$1.')
		.trim()
		.replace(/\s+/g, ' ')
		.replace(/^coti /, '')
		.replace(/^por favor | por favor$/g, '')
		// Normalize common requests, leaving negations, extra clauses and other sites intact.
		.replace(
			/^(?:me (?:conseguis|traes)|busca(?:me)?|bajame|quiero (?:ver|consultar)|quisiera consultar|mostrame) (?:(?:el|las?|los) )?(?:obs\.?|observaciones|datos|barridos|archivo)(?= (?:de|para))/,
			'carga observaciones'
		)
		.replace(/^carga observaciones del radar (del |para el )/, 'carga observaciones $1')
		.replace(/^carga observaciones de (kbyx|cayo ?hueso) /, 'carga observaciones del radar de $1 ')
		.replace(
			/^(?:quiero|quisiera) (?:empezar a )?(?:ver|consultar) (kbyx|cayo ?hueso) (?:el |del )?/,
			'carga observaciones del radar de $1 del '
		)
		.replace(
			/^(?:quiero (?:ver|visualizar)|mostrame|abri) (reflectividad|velocidad radial) /,
			'ppi de $1 '
		)
		.replace(
			/^(?:llevame|pasemos|podes ir|cambia la vista|anda) a la (primera|segunda|ultima|activa|anterior|siguiente)(?: observacion)?$/,
			'$1'
		)
		.replace(/^(mostrame|abri) /, 'muestrame ')
		.replace(/^muestrame la (siguiente|anterior)( observacion)?$/, '$1')
		.replace(/^pasa a la siguiente$/, 'siguiente')
		.replace(/^volve a la anterior$/, 'anterior')
		.replace(/\b(primera|segunda|ultima) (?:q|que) (?:bajaste|descargaste|cargaste)$/, '$1')
		.replace(/^la (?:q|que) esta activa$/, 'la activa')
		.replace(/^la 1$/, 'la primera');
	if (pendingDate) {
		const changed = /^(?:no )?(?:mejor|ahora) (?:las )?de (\d{4}-\d\d-\d\d)$/.exec(text);
		if (changed && readDate(changed[1]))
			return { kind: 'askTime', date: changed[1], limit: pendingLimit } as const;
	}
	if (
		/^(hola|ayuda|comandos|ayuda de navegacion|que (?:puedes|podes) hacer|en que me (?:ayudas|podes ayudar)|que es process)$/.test(
			text
		)
	)
		return { kind: 'help' } as const;
	if (/^que (?:es|significa|representa) (un |el )?ppi$/.test(text))
		return { kind: 'explain' } as const;
	if (/^(?:ayuda |que es (?:la )?)?elevacion$/.test(text))
		return { kind: 'elevationHelp' } as const;
	if (/^(?:ayuda |que es (?:la )?)?hora local$/.test(text)) return { kind: 'timeHelp' } as const;
	if (/^(?:ayuda |que es (?:la )?)?ubicacion(?: del radar)?$/.test(text))
		return { kind: 'locationHelp' } as const;
	if (/^(?:abre |muestrame )?la mas reciente(?: en ppi)?$/.test(text))
		return { kind: 'ppi', target: 'last' } as Ppi;
	const destinations = {
		primera: 'first',
		segunda: 'second',
		ultima: 'last',
		activa: 'active',
		siguiente: 'forward',
		anterior: 'back'
	} as const;
	const command =
		/^(?:(?:abre |muestrame |ver )?(?:un |el )?(ppi)(?: de (reflectividad|velocidad radial))?)?(?: ?(?:de la |la )?(?:observacion )?(primera|segunda|ultima|activa|siguiente|anterior)(?: observacion)?)?(?: (?:(?:de|en) )?(reflectividad|velocidad radial))?(?: (?:a |en )?(?:elevacion )?(-?\d+(?:\.\d+)?)(?:°| grados?)?)?$/.exec(
			text
		);
	if (command && (command[1] || command[3]) && !(command[2] && command[4])) {
		const action: Ppi = { kind: 'ppi' };
		if (command[3]) action.target = destinations[command[3] as keyof typeof destinations];
		const moment = command[2] || command[4];
		if (moment) action.product = moment === 'reflectividad' ? 'dBZ' : 'V';
		if (command[5]) {
			action.elevation = Number(command[5]);
			if (!Number.isFinite(action.elevation)) return { kind: 'unknown' } as const;
		}
		return action;
	}
	if (
		/^(?:lista|enumera|mostrame|muestrame) (?:las )?observaciones (?:abiertas|cargadas)$/.test(text)
	)
		return { kind: 'list' } as const;
	if (/^(ver |muestrame |abre )?(el listado|la lista|las observaciones)$/.test(text))
		return { kind: 'list' } as const;
	if (/^(baja|carga|descarga) otras 12$/.test(text)) return { kind: 'next' } as const;
	if (/^(carga |baja )?(las )?siguientes( 12)?$/.test(text)) return { kind: 'next' } as const;
	if (
		/^(?:(?:deja )?cancelar?|(?:anula|descarta|borra|cancela) (?:la fecha|la solicitud|el pedido) pendiente)$/.test(
			text
		)
	)
		return { kind: 'reset' } as const;

	// Normalize recency before extracting the quantity and the local calendar day.
	const recentText = text
		.replace(/^(?:quiero(?: ver)?|carga|cargame|busca|baja|descarga|dame|traeme|muestrame) /, '')
		.replace(/^las? /, '')
		.replace(
			/^observaciones( de \d{4}-\d\d-\d\d)? (?:las )?(\d+ )?(?:mas recientes|ultimas)$/,
			'ultimas $2observaciones$1'
		)
		.replace(
			/^(\d+) (?:observaciones mas recientes|ultimas observaciones|mas recientes observaciones)\b/,
			'ultimas $1 observaciones'
		)
		.replace(/^ultima observacion\b/, 'ultimas 1 observaciones');
	const recent =
		/^(?:ultimas|mas recientes) (?:(\d+) )?observaciones(?: de (\d{4}-\d\d-\d\d))?$/.exec(
			recentText
		);
	if (recent) {
		const limit = Number(recent[1] ?? pendingLimit ?? batchPolicy.limit);
		const date = readDate(recent[2] || pendingDate || resolveCotiDate('hoy', now));
		if (!date || limit < 1 || limit > batchPolicy.limit) return { kind: 'unknown' } as const;
		return { kind: 'load', date, from: '00:00', latest: true, limit } as const;
	}
	const request =
		/^(?:carga|cargame|cargar|baja|descarga|dame|traeme|quiero) (?:(?:todas las|las) )?(?:(\d+) )?observaciones (?:del radar de (?:cayo ?hueso|kbyx) )?(?:del |de |para el )?(?:dia )?(\d{4}-\d\d-\d\d|\d{1,2} de [a-z]+ de \d{4})(?: del radar de (?:cayo ?hueso|kbyx))?(?: (.*))?$/.exec(
			text
		);
	const date = request ? readDate(request[2]) : pendingDate;
	if (!date) return { kind: 'unknown' } as const;
	const limit = request?.[1] ? Number(request[1]) : request ? undefined : pendingLimit;
	if (limit !== undefined && (limit < 1 || limit > batchPolicy.limit))
		return { kind: 'unknown' } as const;
	const size = limit !== undefined && limit !== batchPolicy.limit ? { limit } : {};
	if (request && !request[3]) return { kind: 'askTime', date, ...size } as const;
	const hours = 'una dos tres cuatro cinco seis siete ocho nueve diez once doce'.split(' ');
	const answer = (request ? request[3] : text)
		.replace(/^(?:arranca|empeza|me sirve empezar|podemos empezar) (?:a|desde) /, 'desde ')
		.replace(
			/\b([a-z]+|\d{1,2}) de la (manana|tarde|noche)\b/,
			(_, value: string, period: string) => {
				const number = hours.indexOf(value) + 1 || Number(value);
				return String(number) + (period === 'manana' ? 'am' : 'pm');
			}
		);
	const time =
		/^(?:ok )?(?:(?:que sea|dame|damelas|traeme|carga|cargalas|ponme|quiero) )?(?:(?:a partir de|desde|a) (?:las? )?)?(\d{1,2})(?::([0-5]\d))? *(am|pm)?(?: hora local)?$/.exec(
			answer
		);
	if (!time) return { kind: 'unknown' } as const;
	let hour = Number(time[1]);
	if (time[3]) {
		if (hour < 1 || hour > 12) return { kind: 'unknown' } as const;
		hour = (hour % 12) + (time[3] === 'pm' ? 12 : 0);
	} else if (hour > 23 || !time[2]) return { kind: 'unknown' } as const;
	return {
		kind: 'load',
		...size,
		date,
		from: String(hour).padStart(2, '0') + ':' + (time[2] ?? '00')
	} as const;
}
