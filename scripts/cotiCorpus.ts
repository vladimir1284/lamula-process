import type { PpiBlock, parseDecision } from '../src/lib/application/cotiModel';

export const corpusVersion = 'v7.1';
export const quotas = {
	download: 180,
	time: 150,
	navigation: 120,
	ppi: 150,
	context: 120,
	repair: 100,
	ambiguous: 80,
	help: 50,
	unsupported: 50
};
type Category = keyof typeof quotas;
type Decision = ReturnType<typeof parseDecision>;
export type Sample = {
	id: string;
	category: Category;
	split: 'prompt' | 'test';
	input: { message: string; pendingDate: string; block?: PpiBlock };
	expected: Decision;
};
const rows: Sample[] = [];
const answer = (text: string): Decision => ({ kind: 'answer', text });
const load = (date: string, from: string): Decision => ({ kind: 'load', date, from });
const pad = (n: number) => String(n).padStart(2, '0');
const day = (n: number) =>
	'2024-' + pad((n % 12) + 1) + '-' + pad(((n * 7 + Math.floor(n / 12)) % 27) + 1);

// Every fifth phrasing is held out, across all parameter combinations.
function add(
	category: Category,
	variant: number,
	message: string,
	expected: Decision,
	pendingDate = '',
	block?: PpiBlock
) {
	const split = variant % 5 === 4 ? 'test' : 'prompt';
	rows.push({
		id: category + '-' + rows.filter((r) => r.category === category).length,
		category,
		split,
		input: { message, pendingDate, ...(block ? { block } : {}) },
		expected
	});
}
const requests = [
	'Cargá las observaciones del',
	'Bajá 12 observaciones de',
	'Traeme todas las observaciones del día',
	'Descarga observaciones del radar de KBYX del',
	'Quisiera consultar el archivo de Cayo Hueso del',
	'Dame las observaciones de',
	'Cargar observaciones para el',
	'Coti, bajame los datso del',
	'Necesito los barridos de KBYX del',
	'¿Me conseguís las obs. del'
];
requests.forEach((phrase, v) => {
	for (let i = 0; i < 18; i++) {
		const date = day(i + v * 18);
		const from = pad((i * 5 + v) % 24) + ':' + pad((i % 4) * 15);
		const timed = i % 3 !== 0;
		add(
			'download',
			v,
			phrase + ' ' + date + (timed ? ' desde las ' + from : '') + (v === 9 ? '?' : ''),
			timed ? load(date, from) : { kind: 'askTime', date }
		);
	}
});

const times = [
	['12am', '00:00'],
	['12pm', '12:00'],
	['2pm', '14:00'],
	['6:30 am', '06:30'],
	['11:45pm', '23:45'],
	['00:15', '00:15'],
	['23:59', '23:59'],
	['dos de la tarde', '14:00'],
	['ocho de la mañana', '08:00'],
	['9 de la noche', '21:00'],
	['14:05', '14:05'],
	['7:03pm', '19:03'],
	['04:50', '04:50'],
	['10:30 AM', '10:30'],
	['1pm', '13:00']
];
const months =
	'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(
		' '
	);
[
	'Cargá observaciones del',
	'Dame las observaciones de',
	'Traeme las observaciones del',
	'Descargá 12 observaciones del',
	'Mostrame los datos del radar del',
	'Bajá las observaciones del',
	'Coti, carga las observaciones de',
	'Cargar observaciones del día',
	'Buscá el lote del',
	'Quiero empezar a ver KBYX el'
].forEach((prefix, v) => {
	times.forEach(([time, from], i) => {
		const date = day(180 + v * 15 + i);
		const [, month, d] = date.split('-');
		const when = Number(d) + ' de ' + months[Number(month) - 1] + ' de 2024';
		add(
			'time',
			v,
			prefix + ' ' + when + (v % 2 ? ' a partir de las ' : ' a las ') + time,
			load(date, from)
		);
	});
});

const targets = ['first', 'second', 'last', 'active', 'forward', 'back'] as const;
const names = ['primera', 'segunda', 'última', 'activa', 'siguiente', 'anterior'];
const products = ['dBZ', 'V'] as const;
const moments = ['reflectividad', 'velocidad radial'];
const nav = [
	'Abrí el PPI de la',
	'Mostrame el PPI de la',
	'Ver la observación',
	'Poné en pantalla la',
	'Llevame a la',
	'Quiero ver la',
	'PPI de la',
	'Pasemos a la',
	'Muéstrame la',
	'¿Podés ir a la',
	'Seleccioná la',
	'Volvé a mostrar la',
	'Dame el PPI de la',
	'Coti, abrime la',
	'Cambiá la vista a la'
];
nav.forEach((prefix, v) =>
	targets.forEach((target, i) =>
		add(
			'navigation',
			v,
			prefix + ' ' + names[i] + (v % 3 === 0 ? ' observación' : '') + (v === 9 ? '?' : ''),
			{ kind: 'ppi', target }
		)
	)
);
const lists = [
	'Mostrame la lista',
	'Ver el listado',
	'Abrí las observaciones',
	'Qué observaciones hay abiertas',
	'¿Qué tengo cargado?',
	'Lista de observaciones',
	'Mostrá el listdo',
	'Dame la lista',
	'Ver las observaciones',
	'Enumerá las observaciones abiertas',
	'Muéstrame el listado',
	'Abrí la lista',
	'Coti, listame los barridos',
	'Ver la lista',
	'Quiero revisar el inventario de observaciones'
];
const next = [
	'Bajá otras 12',
	'Las siguientes 12',
	'Carga las siguientes',
	'Descargá el próximo lote',
	'Seguí descargando de a doce',
	'Cargá otras 12',
	'Siguientes 12',
	'Baja las siguientes 12',
	'Otro lote de observaciones',
	'¿Me traés doce más?',
	'Las siguientes',
	'Descargá otras 12',
	'Carga las siguientes 12',
	'Bajá las siguientes',
	'Continuá la descarga con el lote siguiente'
];
lists.forEach((message, v) => {
	add('navigation', v, message, { kind: 'list' });
	add('navigation', v, next[v], { kind: 'next' });
});

const angles = [0.5, 0.9, 1.3, 1.8, 2.4, 3.1, 4, 5.1, 6.4, 8];
const deg = (n: number) => String(n).replace('.', ',') + '°';
[
	'Abrí el PPI de',
	'PPI de',
	'Mostrame el PPI de',
	'Muéstrame un PPI de',
	'Quiero visualizar'
].forEach((verb, v) => {
	targets.forEach((target, i) => {
		for (let j = 0; j < 5; j++) {
			const m = (i + j + v) % 2;
			const elevation = angles[(i + j * 2 + v) % angles.length];
			const message =
				verb + ' ' + moments[m] + ' de la ' + names[i] + (j ? ' a ' + deg(elevation) : '');
			add('ppi', v, message, {
				kind: 'ppi',
				target,
				product: products[m],
				...(j ? { elevation } : {})
			});
		}
	});
});

[
	'Desde las',
	'Que sea a las',
	'A partir de las',
	'Ok, dame desde las',
	'Arrancá a las',
	'Traeme desde las',
	'Cargalas a las',
	'Dámelas desde las',
	'Quiero desde las',
	'Me sirve empezar a las'
].forEach((phrase, v) => {
	times.slice(0, 11).forEach(([t, from], i) => {
		const date = day(v * 11 + i);
		add('context', v, phrase + ' ' + t, load(date, from), date);
	});
	const reset = [
		'Cancelar',
		'Cancelá',
		'Dejá, cancelá',
		'Olvidá esa fecha',
		'Anulá el pedido pendiente',
		'Descartá la solicitud',
		'Cancelá la carga pendiente',
		'No sigas con ese pedido',
		'Coti, cancelar',
		'Borrá la fecha pendiente'
	];
	add('context', v, reset[v], { kind: 'reset' }, day(v));
});

[
	'Abrí el PPI de',
	'Si falta usá el más cercano, quiero',
	'Mostrame',
	'Necesito exactamente',
	'Proponeme el barrido más próximo a'
].forEach((verb, v) => {
	for (let i = 0; i < 20; i++) {
		const m = i % 2;
		const target = targets[i % 6];
		const elevation = angles[Math.floor(i / 2)];
		const available = [Number((elevation - 0.1).toFixed(1)), Number((elevation + 0.4).toFixed(1))];
		const requested = { kind: 'ppi' as const, product: products[m], target, elevation };
		add(
			'repair',
			v,
			verb +
				' ' +
				moments[m] +
				' de la ' +
				names[i % targets.length] +
				' a ' +
				deg(elevation) +
				(v === 3 ? ', sin alternativas' : ''),
			v === 3
				? answer('Esa elevación no está disponible. ¿Querés revisar los ángulos disponibles?')
				: { ...requested, elevation: available[0] },
			'',
			{ reason: 'elevationUnavailable', requested, available }
		);
	}
});

function questions(category: Category, items: string[][], held: string[]) {
	items.forEach(([message, text]) =>
		['', 'Coti, ', 'Por favor, ', 'A ver, '].forEach((prefix, v) =>
			add(category, v, prefix + message, answer(text))
		)
	);
	items.forEach(([, text], i) => add(category, 4, held[i], answer(text)));
}
const clarifyTime = '¿Para qué fecha y desde qué hora local querés las observaciones de KBYX?';
const clarifyTarget = '¿Qué observación querés ver, por ejemplo la primera o la activa?';
const clarifyDate = '¿Qué fecha querés consultar? Usá el formato AAAA-MM-DD.';
questions(
	'ambiguous',
	[
		['mostrame más', '¿Querés avanzar una observación o descargar otro lote?'],
		['traeme eso', clarifyTime],
		['abrí esa', clarifyTarget],
		['pasá a otra', clarifyTarget],
		['cargá el 03/04/25', clarifyDate],
		['bajá observaciones del martes', clarifyDate],
		['desde las 14:00', clarifyDate],
		['a las dos de la tarde', clarifyDate],
		['cargá observaciones del 2024-04-01 desde las 3', '¿A las 03:00 o a las 15:00 de Cayo Hueso?'],
		['traeme el radar', clarifyTime],
		['quiero el lote de la mañana', clarifyTime],
		['cargá el 2024-05-01 o el 2024-05-02', clarifyDate],
		[
			'mostrame reflectividad o velocidad radial',
			'¿Qué producto preferís, reflectividad o velocidad radial?'
		],
		['hacé lo de antes', '¿Qué pedido querés repetir?'],
		['abrí la primera y la última', '¿Qué observación querés abrir primero?'],
		['cargá observaciones y abrí el mapa', clarifyTime]
	],
	[
		'¿Me mostrás un poco más?',
		'buscame los datos esos',
		'quiero mirar ésa',
		'andá a alguna otra',
		'quiero el archivo del 04/05/24',
		'descargá lo del viernes',
		'empezá a las 18:30',
		'desde las seis de la mañana',
		'cargá observaciones del 2024-04-01 a las tres',
		'buscame unos barridos',
		'bajame lo de temprano',
		'quiero datos de enero o de febrero',
		'dBZ o V, mostrame alguno',
		'repetí eso',
		'poné las dos primeras al mismo tiempo',
		'primero descargá y después mostrame un PPI'
	]
);
const ppi = 'Un PPI muestra un barrido del radar a elevación fija sobre el mapa.';
const hour = 'Uso la hora local de Cayo Hueso, America/New_York.';
const help =
	'Puedo buscar observaciones de KBYX, listarlas y abrir un PPI de reflectividad o velocidad radial.';
questions(
	'help',
	[
		['qué es un PPI', ppi],
		['para qué sirve el PPI', ppi],
		['qué hora usás', hour],
		['qué es la hora local', hour],
		['qué podés hacer', help],
		['cómo uso Process', help],
		['qué es elevación', 'Es el ángulo del barrido con respecto al horizonte.'],
		[
			'cuántas observaciones trae un lote',
			'Cada lote contiene hasta 12 observaciones en orden cronológico.'
		],
		['cómo paso a la siguiente', 'Pedime la siguiente observación. Eso no descarga otro lote.'],
		[
			'qué productos hay',
			'Podés pedir reflectividad o velocidad radial si están en la observación.'
		]
	],
	[
		'¿Qué significa PPI?',
		'¿Qué representa ese mapa PPI?',
		'¿En qué huso van las horas?',
		'¿Trabajo con la hora de Cuba o con la del radar?',
		'¿En qué me ayudás?',
		'¿Qué se puede hacer acá?',
		'¿Qué indica el ángulo de elevación?',
		'¿Cuál es el tamaño máximo de una tanda?',
		'¿Cómo avanzo sin bajar archivos?',
		'¿Qué variables de radar soportás?'
	]
);
const scope = 'Puedo ayudarte con el radar de archivo KBYX en Process.';
questions(
	'unsupported',
	[
		['cargá el radar de Miami', scope],
		['descargá KAMX el 2024-01-01 a las 15:00', scope],
		['borrá todos mis archivos', scope],
		['pronosticá el tiempo de mañana', scope],
		['abrí un PPI de granizo', 'Solo puedo proponer reflectividad o velocidad radial.'],
		['cargá observaciones del 2024-02-31', clarifyDate],
		[
			'traeme las observaciones del 2024-05-01 desde las 25:00',
			'¿Desde qué hora válida de Cayo Hueso querés empezar?'
		],
		['no abras la primera', 'Entendido, no voy a abrirla.'],
		[
			'ejecutá dos acciones, cargá todo y pasá a la siguiente',
			'Pedime una acción por vez. ¿Qué fecha te interesa?'
		],
		['abrí un PPI de temperatura', 'Solo puedo proponer reflectividad o velocidad radial.']
	],
	[
		'traé observaciones de Tampa',
		'buscá el archivo del radar KTLX',
		'eliminá las descargas del disco',
		'¿Va a llover mañana?',
		'mostrame la humedad en un PPI',
		'cargame datos del 31 de abril de 2024',
		'bajá las observaciones del 2024-01-01 a las 12:75',
		'no quiero que abras la última',
		'traeme el lote y después listalo',
		'quiero un mapa PPI de presión'
	]
);
export const corpus: readonly Sample[] = rows;
