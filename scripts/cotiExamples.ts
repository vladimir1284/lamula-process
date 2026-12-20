// Synthetic examples only. Every entry is sent to the model provider.
export const examples = [
	{
		message: 'Coti, traeme las observaciones del 2024-12-15',
		expected: { kind: 'askTime', date: '2024-12-15' }
	},
	{
		message: 'Desde las dos de la tarde',
		pendingDate: '2024-12-15',
		expected: { kind: 'load', date: '2024-12-15', from: '14:00' }
	},
	{
		message: 'Desde las dos de la tarde',
		expected: { kind: 'answer', text: '¿Para qué fecha querés las observaciones de las 14:00?' }
	},
	{ message: 'Mostrame la lista', expected: { kind: 'list' } },
	{ message: 'Pasá a la siguiente', expected: { kind: 'ppi', target: 'forward' } },
	{ message: 'Volvé a la anterior', expected: { kind: 'ppi', target: 'back' } },
	{ message: 'Bajá otras 12', expected: { kind: 'next' } },
	{
		message: 'Mostrame el PPI de la última en velocidad radial a 0,5°',
		expected: { kind: 'ppi', target: 'last', product: 'V', elevation: 0.5 }
	},
	{
		message: 'Abrí el PPI de reflectividad de la segunda',
		expected: { kind: 'ppi', target: 'second', product: 'dBZ' }
	},
	{ message: 'Dejá, cancelá', pendingDate: '2024-12-15', expected: { kind: 'reset' } },
	{
		message: 'Mostrame más',
		expected: {
			kind: 'answer',
			text: '¿Querés pasar a la siguiente observación o descargar otro lote?'
		}
	},
	{
		message: 'No abras el PPI',
		expected: { kind: 'answer', text: 'Entendido. No voy a abrir el PPI.' }
	},
	{
		message: 'Cargá las observaciones del 2024-12-15 y abrí la primera',
		expected: {
			kind: 'answer',
			text: 'Vamos por partes. ¿Desde qué hora querés cargar las observaciones del 15 de diciembre?'
		}
	}
] as const;

export const demonstrations = examples.map(({ message, expected, ...context }) => ({
	entrada: { message, pendingDate: '', ...context },
	salida: { date: '', from: '', text: '', ...expected }
}));
