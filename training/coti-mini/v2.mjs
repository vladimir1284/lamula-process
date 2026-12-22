import { miniPrompt } from '../../scripts/cotiMini.mjs';
export const promptV2 =
	miniPrompt +
	' En load agregá limit (1 a 12, por defecto 12) y order (latest si pide las más recientes, con from vacío, o from para una hora inicial). En load usá today o yesterday para hoy o ayer, o YYYY-MM-DD. Si pide las últimas sin fecha usá today. En correcciones conservá los campos de previous que no cambian. Sin contexto suficiente, pedí aclaración.';

// Keep complete paraphrase families in a single split.
export function extend(groups) {
	const templates = {
		train: [
			'Carga las últimas N observaciones de DAY',
			'Dame las N observaciones más recientes de DAY',
			'Quiero N observaciones de DAY desde las 5pm',
			'Mejor las de DAY',
			'Sí, pero solo N',
			'Solo N observaciones'
		],
		validation: [
			'Busca las últimas N observaciones de DAY',
			'Carga N observaciones de DAY desde las 5pm',
			'Ahora las de DAY',
			'Solamente N'
		],
		test: [
			'Traeme las N más recientes de DAY',
			'Baja N observaciones de DAY a partir de las 17:00',
			'Mejor de DAY',
			'Mejor solo N'
		]
	};
	for (const [split, rows] of Object.entries(groups)) {
		for (const r of rows)
			if (r.expected.kind === 'load') r.expected = { ...r.expected, limit: 12, order: 'from' };
		const add = (category, message, expected, previous) =>
			rows.push({
				id: 'v2-' + split + '-' + rows.length,
				category,
				input: { message, pendingDate: '', previous },
				expected
			});
		const latestToday = { kind: 'load', date: 'today', order: 'latest', from: '', limit: 12 };
		const recent = {
			train: 'Dame las últimas N observaciones',
			validation: 'Busca las N observaciones más recientes',
			test: 'Carga las últimas N observaciones'
		}[split];
		for (let n = 1; n <= 12; n++)
			add('quantity', recent.replace('N', String(n)), { ...latestToday, limit: n });
		add(
			'quantity',
			{
				train: 'Dame las observaciones más recientes de hoy',
				validation: 'Quiero ver las últimas observaciones',
				test: 'quiero observaciones de hoy, las más recientes'
			}[split],
			latestToday
		);
		for (const [day, date] of [
			['hoy', 'today'],
			['ayer', 'yesterday']
		]) {
			for (let n = 1; n <= 12; n++) {
				const latest = { kind: 'load', date, limit: n, order: 'latest', from: '' };
				for (const template of templates[split]) {
					const message = template.replace(/\bN\b/, String(n)).replace('DAY', day);
					if (!template.includes('DAY')) {
						const previous = { date, limit: (n % 12) + 1, order: 'latest', from: '' };
						add('revision', message, latest, previous);
						const time = { order: 'from', from: String(8 + n).padStart(2, '0') + ':30' };
						add('revision', message, { ...latest, ...time }, { ...previous, ...time });
					} else if (!template.includes(' N ')) {
						add('revision', message, latest, {
							date: day === 'ayer' ? 'today' : 'yesterday',
							limit: n,
							order: 'latest',
							from: ''
						});
					} else
						add(
							'quantity',
							message,
							/5pm|17:00/.test(message) ? { ...latest, order: 'from', from: '17:00' } : latest
						);
				}
			}
		}
		for (const message of {
			train: [
				'Solo 3',
				'Mejor las de ayer',
				'No cargues las últimas 5 observaciones',
				'Dame las últimas 13 observaciones'
			],
			validation: ['Solamente 2', 'No descargues las últimas 8 observaciones'],
			test: [
				'Mejor solo 4',
				'No quiero que bajes las últimas 5 observaciones',
				'Carga las últimas 30 observaciones'
			]
		}[split]) {
			add('guard', message, {
				kind: 'answer',
				text: 'Indicá un día y una cantidad de 1 a 12 observaciones.'
			});
		}
	}
}
