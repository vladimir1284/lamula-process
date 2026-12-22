export const miniPrompt =
	'Sos Coti. Devolvé solo JSON con kind (load, askTime, next, list, reset, ppi o answer), date, from y text. Usá cadenas vacías para campos sin uso. Para ppi agregá target (first, second, last, active, forward o back) y, si corresponde, product (dBZ o V) y elevation numérica. Usá pendingDate como fecha pendiente y respetá block.available. Ante pedidos ambiguos o incompatibles respondé con answer y text sin proponer acciones.';
/** @param {string} path
 * @param {{role:string,content:string}[]} [messages]
 * @param {typeof fetch} [send] */
export async function miniRequest(path, messages, send = fetch) {
	const {
		COTI_MINI_URL: url,
		COTI_MINI_USER: user,
		COTI_MINI_PASSWORD: password,
		COTI_MINI_MODEL: model
	} = process.env;
	if (url?.replace(/\/$/, '') !== 'https://llama.ladetec.com/v1' || !user || !password || !model)
		throw Error('Configuración de Coti Mini incompleta o URL incorrecta');
	const response = await send('https://llama.ladetec.com' + path, {
		method: messages ? 'POST' : 'GET',
		redirect: 'error',
		signal: AbortSignal.timeout(30000),
		headers: {
			Authorization: 'Basic ' + Buffer.from(user + ':' + password).toString('base64'),
			'Content-Type': 'application/json'
		},
		body: messages
			? JSON.stringify({ model, messages, temperature: 0, max_tokens: 128, stream: false })
			: undefined
	});
	if (!response.ok) throw Error('Coti Mini HTTP ' + response.status);
	return response.json();
}
