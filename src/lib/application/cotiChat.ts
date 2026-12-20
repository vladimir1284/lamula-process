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

export function interpretCoti(input: string, pendingDate = '', now = new Date()) {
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
		.replace(/^(mostrame|abri) /, 'muestrame ')
		.replace(/^muestrame la (siguiente|anterior)( observacion)?$/, '$1')
		.replace(/^pasa a la siguiente$/, 'siguiente')
		.replace(/^volve a la anterior$/, 'anterior');
	if (/^(hola|ayuda|comandos|ayuda de navegacion|que puedes hacer|que es process)$/.test(text))
		return { kind: 'help' } as const;
	if (/^que es (un |el )?ppi$/.test(text)) return { kind: 'explain' } as const;
	if (/^(?:ayuda |que es (?:la )?)?elevacion$/.test(text))
		return { kind: 'elevationHelp' } as const;
	if (/^(?:ayuda |que es (?:la )?)?hora local$/.test(text)) return { kind: 'timeHelp' } as const;
	if (/^(?:ayuda |que es (?:la )?)?ubicacion(?: del radar)?$/.test(text))
		return { kind: 'locationHelp' } as const;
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
	if (/^(ver |muestrame |abre )?(el listado|la lista|las observaciones)$/.test(text))
		return { kind: 'list' } as const;
	if (/^(baja|carga|descarga) otras 12$/.test(text)) return { kind: 'next' } as const;
	if (/^(carga |baja )?(las )?siguientes( 12)?$/.test(text)) return { kind: 'next' } as const;
	if (/^(?:deja )?cancelar?$/.test(text)) return { kind: 'reset' } as const;

	const request =
		/^(?:carga|cargame|cargar|baja|descarga|dame|traeme) (?:(?:todas las|las|12) )?observaciones (?:del radar de (?:cayo ?hueso|kbyx) )?(?:del |de |para el )?(?:dia )?(\d{4}-\d\d-\d\d|\d{1,2} de [a-z]+ de \d{4})(?: del radar de (?:cayo ?hueso|kbyx))?(?: (.*))?$/.exec(
			text
		);
	const date = request ? readDate(request[1]) : pendingDate;
	if (!date) return { kind: 'unknown' } as const;
	if (request && !request[2]) return { kind: 'askTime', date } as const;
	const hours = 'una dos tres cuatro cinco seis siete ocho nueve diez once doce'.split(' ');
	const answer = (request ? request[2] : text).replace(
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
		date,
		from: String(hour).padStart(2, '0') + ':' + (time[2] ?? '00')
	} as const;
}
