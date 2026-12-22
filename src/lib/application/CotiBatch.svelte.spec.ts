import { mount, unmount, tick } from 'svelte';
import { it, expect, vi } from 'vitest';
import CotiBatch from './CotiBatch.svelte';
import type { ObservationActor } from './loadBatch';
import { locale } from '../i18n';

function observation(id: string, minute: number) {
	return {
		id,
		timestamp: new Date(2024, 1, 1, 12, minute).toISOString(),
		site: { code: id, name: id, lat: 0, lon: 0 },
		movements: [
			{ id: 1, kind: 'PPI', channels: [{ id: 1, moment: 'dBZ', scans: [{ angleDeg: 1 }] }] }
		]
	};
}
async function panel(model?: { label: string; ask: () => Promise<unknown> }, first = false) {
	locale.set('es');
	if (!first) localStorage.setItem('coti.terms.v2', 'accepted');
	const target = document.createElement('div');
	document.body.append(target);
	const context = {
		observations: [{ observation: observation('Local', 2) }],
		activeObservationId: 'Local'
	};
	const actor = { getSnapshot: () => ({ context }) } as unknown as ObservationActor;
	const props = {
		model,
		actor,
		open: true,
		sites: {},
		activeId: 'Local',
		onclose: vi.fn(),
		onppi: vi.fn(),
		onlist: vi.fn(),
		loadSites: vi.fn(),
		editSite: vi.fn()
	};
	const app = mount(CotiBatch, { target, props });
	await tick();
	async function click(label: string) {
		const button = Array.from(target.querySelectorAll('button')).find(
			(b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label
		);
		if (!button) throw Error(target.textContent ?? '');
		button.click();
		await tick();
	}
	async function send(text: string) {
		const input = target.querySelector<HTMLInputElement>('form input')!;
		input.value = text;
		input.dispatchEvent(new Event('input'));
		await tick();
		input.form!.dispatchEvent(new Event('submit', { cancelable: true }));
		await tick();
		await tick();
	}
	return {
		...props,
		send,
		context,
		click,
		target,
		close: async () => {
			await unmount(app);
			target.remove();
		}
	};
}
it('mantiene la cotorra y el chat al mostrar listado y PPI local', async () => {
	const p = await panel();
	try {
		await p.click('Ver observaciones');
		expect(p.onlist).toHaveBeenCalledOnce();
		await p.click('PPI de la observación activa');
		expect(p.onppi).toHaveBeenCalledWith(expect.objectContaining({ observationId: 'Local' }));
		expect(p.onclose).not.toHaveBeenCalled();
		expect(p.target.querySelector('aside img')?.getAttribute('src')).toBe('/coti.png');
	} finally {
		await p.close();
	}
});
it.each([true, false])('fija el radar al proponer y comprueba si se cerró (%s)', async (closed) => {
	const p = await panel({
		label: 'fake',
		ask: async () => ({ kind: 'ppi', target: 'active', date: '', from: '', text: '' })
	});
	try {
		p.target.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
		await tick();
		await p.send('PPI de la activa');
		expect(p.onppi).not.toHaveBeenCalled();
		p.context.observations.push({ observation: observation('Otro', 3) });
		p.context.activeObservationId = 'Otro';
		if (closed) p.context.observations.shift();
		await p.click('Confirmar');
		if (closed) expect(p.onppi).not.toHaveBeenCalled();
		else expect(p.onppi).toHaveBeenCalledWith(expect.objectContaining({ observationId: 'Local' }));
	} finally {
		await p.close();
	}
});
it('ofrece solo ángulos presentes y espera una orden exacta', async () => {
	const p = await panel();
	try {
		await p.send('PPI de velocidad radial a 0,5°');
		expect(p.target.querySelector('[role=alert]')?.textContent).toContain('Reflectividad 1°');
		await p.send('PPI a 1.01°');
		expect(p.onppi).not.toHaveBeenCalled();
		await p.send('PPI de reflectividad a 1°');
		expect(p.onppi).toHaveBeenCalledOnce();
	} finally {
		await p.close();
	}
});
import { ModelRateLimit } from './cotiClient';
import { version } from './cotiPrompt';
it.each(['429', 'network', 'extra', 'truncated', 'cancel'])(
	'el inspector limita datos y no ejecuta ante %s',
	async (reason) => {
		const ask = vi.fn(async () => {
			if (reason === '429') throw new ModelRateLimit('private');
			if (reason === 'network') throw Error('private.key 22.1,-81.2');
			if (reason === 'truncated') return '{"kind":';
			const action = { kind: 'ppi', target: 'first', date: '', from: '', text: '' };
			return reason === 'extra' ? { ...action, file: 'private.obs' } : action;
		});
		const p = await panel({ label: 'fake', ask });
		try {
			p.target.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
			await tick();
			await p.send('22.1, -81.2');
			expect(ask).not.toHaveBeenCalled();
			await p.send('private message');
			if (reason === 'cancel') await p.click('Cancelar');
			expect(ask).toHaveBeenCalledExactlyOnceWith('private message', '', expect.any(Function));
			expect(p.onppi).not.toHaveBeenCalled();
			expect(p.onlist).not.toHaveBeenCalled();
			const inspector = p.target.querySelector('details')!;
			expect(inspector.querySelectorAll('li')).toHaveLength(0);
			expect(inspector.querySelector('p')?.textContent).toMatch(
				new RegExp(
					'^' +
						version +
						' · ' +
						(reason === '429' ? 'HTTP 429' : reason === 'cancel' ? 'ppi' : 'failed') +
						' · \\d+ ms$'
				)
			);
		} finally {
			await p.close();
		}
	}
);

let catalogDelay: Promise<void> | undefined;
// Only resident files. Fail the test if the panel attempts any download.
vi.mock('../aws-explorer/nexradS3', () => ({
	listVolumeScans: async () => {
		await catalogDelay;
		return ['Later', 'Early'].map((key, i) => ({
			key,
			timestamp: new Date(Date.UTC(2024, 11, 15, 19, 2 - i)),
			sizeBytes: 1
		}));
	},
	fetchVolumeScanBytes: async () => {
		throw Error('unexpected download');
	}
}));
it('muestra la primera de un lote parcial sin confundirla con la activa', async () => {
	const p = await panel();
	try {
		const entries = ['Later', 'Early'].map((fileName, i) => ({
			fileName,
			observation: observation(fileName, 2 - i)
		}));
		p.context.observations.push(...entries);
		await p.send('Carga observaciones del 2024-12-15 desde las 14:00');
		await vi.waitFor(() => expect(p.onlist).toHaveBeenCalledOnce());
		await p.send('PPI de la primera');
		expect(p.onppi).toHaveBeenCalledWith(expect.objectContaining({ observationId: 'Early' }));
		await p.send('PPI de la activa');
		expect(p.onppi).toHaveBeenLastCalledWith(expect.objectContaining({ observationId: 'Local' }));
		p.context.observations.pop();
		await p.send('PPI de la primera');
		expect(p.onppi).toHaveBeenCalledTimes(2);
		expect(p.target.querySelector('[role=alert]')?.textContent).toContain('cerró');
	} finally {
		await p.close();
	}
});

it('bloquea el chat hasta aceptar, recuerda y permite retirar la elección', async () => {
	localStorage.removeItem('coti.terms.v2');
	const ask = vi.fn();
	const p = await panel({ label: 'OpenRouter', ask }, true);
	try {
		expect(p.target.querySelector('form')).toBeNull();
		await p.click('Salir sin aceptar');
		expect(p.onclose).toHaveBeenCalledOnce();
		expect(localStorage.getItem('coti.terms.v2')).toBeNull();
		await p.click('Aceptar y continuar');
		expect(p.target.querySelector('form')).toBeTruthy();
		expect(p.target.querySelector('input:checked')).toBeNull();
		expect(ask).not.toHaveBeenCalled();
	} finally {
		await p.close();
	}
	const again = await panel(undefined, true);
	try {
		expect(again.target.querySelector('form')).toBeTruthy();
		await again.click('Revisar términos y retirar aceptación');
		expect(again.target.querySelector('form')).toBeNull();
		expect(localStorage.getItem('coti.terms.v2')).toBeNull();
	} finally {
		await again.close();
	}
});

it('reformula una elevación ausente una vez y espera confirmación', async () => {
	const action = { kind: 'ppi', target: 'active', date: '', from: '', text: '' };
	const ask = vi
		.fn()
		.mockResolvedValueOnce({ ...action, elevation: 2 })
		.mockResolvedValueOnce({ ...action, elevation: 1 });
	const p = await panel({ label: 'fake', ask });
	try {
		p.target.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
		await tick();
		await p.send('PPI de la activa a 2°');
		await tick();
		expect(ask).toHaveBeenCalledTimes(2);
		expect(ask.mock.calls[1][3]).toEqual({
			reason: 'elevationUnavailable',
			requested: { kind: 'ppi', target: 'active', elevation: 2 },
			available: [1]
		});
		expect(p.onppi).not.toHaveBeenCalled();
		await p.click('Confirmar');
		expect(p.onppi).toHaveBeenCalledWith(
			expect.objectContaining({ angleDeg: 1, observationId: 'Local' })
		);
	} finally {
		await p.close();
	}
});

it('valora solo pedidos registrados, permite cambiar y quitar el voto y avisa si falla', async () => {
	const events: Record<string, unknown>[] = [];
	let fail = false;
	vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
		events.push(JSON.parse(String(init.body)));
		return new Response(null, { status: fail ? 500 : 204 });
	});
	const p = await panel();
	try {
		await p.send('hola');
		const buttons = () => p.target.querySelectorAll<HTMLButtonElement>('[role="log"] button');
		expect(buttons()).toHaveLength(0);
		const consent = p.target.querySelector<HTMLInputElement>('input[type=checkbox]')!;
		consent.click();
		await tick();
		await p.send('hola');
		await p.send('ayuda');
		expect(buttons()).toHaveLength(4);
		async function vote(index: number) {
			buttons()[index].click();
			await vi.waitFor(() => expect(buttons()[index].disabled).toBe(false));
			await tick();
		}
		await vote(1);
		expect(buttons()[1].getAttribute('aria-pressed')).toBe('true');
		expect(buttons()[3].getAttribute('aria-pressed')).toBe('false');
		await vote(0);
		await vote(0);
		expect(buttons()[0].getAttribute('aria-pressed')).toBe('false');
		expect(events.filter((e) => e.op === 'rate')).toEqual(
			['unhelpful', 'helpful', null].map((rating) => ({
				op: 'rate',
				session: events[0].session,
				seq: 1,
				rating
			}))
		);
		fail = true;
		await vote(3);
		expect(p.target.textContent).toContain('No se guardó tu valoración');
		consent.click();
		await tick();
		expect(buttons()).toHaveLength(0);
	} finally {
		vi.unstubAllGlobals();
		await p.close();
	}
});

it('Coti Mini pide consentimiento, prioriza el intérprete local y confirma las propuestas', async () => {
	localStorage.removeItem('coti.terms.mini.v1');
	const ask = vi.fn(async () => ({ kind: 'list', date: '', from: '', text: '' }));
	const p = await panel({ label: 'Coti Mini v1', ask });
	try {
		expect(p.target.textContent).toContain('Oracle');
		await p.click('Aceptar y continuar');
		p.target.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
		await tick();
		await p.send('PPI de la activa');
		expect(ask).not.toHaveBeenCalled();
		expect(p.onppi).not.toHaveBeenCalled();
		await p.click('Cancelar');
		await p.send('necesito consultar el inventario');
		expect(ask).toHaveBeenCalledOnce();
		expect(p.onlist).not.toHaveBeenCalled();
	} finally {
		localStorage.removeItem('coti.terms.mini.v1');
		await p.close();
	}
});

it('permite corregir fecha y cantidad sin ejecutar ni consultar a Oracle', async () => {
	localStorage.setItem('coti.terms.mini.v1', 'accepted');
	const ask = vi.fn(async () => ({}));
	const p = await panel({ label: 'Coti Mini v1', ask });
	try {
		p.target.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
		await tick();
		await p.send('carga las últimas 5 observaciones');
		expect(p.target.textContent).toContain('≤ 5');
		await p.send('Mejor las de ayer');
		await p.send('Sí, pero solo 3');
		expect(p.target.textContent).toContain('≤ 3');
		expect(ask).not.toHaveBeenCalled();
		await p.click('Cancelar');
		expect(p.target.textContent).not.toContain('≤ 3');
	} finally {
		localStorage.removeItem('coti.terms.mini.v1');
		await p.close();
	}
});

it('separa conversaciones y olvida la hora pendiente sin cerrar observaciones', async () => {
	const users: { session: string; seq: number }[] = [];
	vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
		const event = JSON.parse(String(init.body));
		if (event.role === 'user') users.push(event);
		return new Response(null, { status: 204 });
	});
	const p = await panel();
	try {
		const consent = p.target.querySelector<HTMLInputElement>('input[type=checkbox]')!;
		consent.click();
		await tick();
		await p.send('Carga 3 observaciones de ayer');
		const field = p.target.querySelector<HTMLInputElement>('form input')!;
		expect(field.placeholder).toBe('14:00');
		field.value = '5pm';
		field.dispatchEvent(new Event('input'));
		await tick();
		await p.click('Nueva conversación');
		expect(field.placeholder).not.toBe('14:00');
		expect(field.value).toBe('');
		expect(p.target.querySelectorAll('[role=log] p')).toHaveLength(1);
		expect(p.context.observations).toHaveLength(1);
		expect(consent.checked).toBe(true);
		await p.send('hola');
		expect(users.map((u) => u.seq)).toEqual([1, 1]);
		expect(users[0].session).not.toBe(users[1].session);
	} finally {
		vi.unstubAllGlobals();
		await p.close();
	}
});

it('descarta la propuesta al iniciar otro chat y mantiene el modo híbrido', async () => {
	localStorage.setItem('coti.terms.mini.v1', 'accepted');
	const ask = vi.fn(async () => ({}));
	const p = await panel({ label: 'Coti Mini v1', ask });
	try {
		const enabled = p.target.querySelector<HTMLInputElement>('input[type=checkbox]')!;
		enabled.click();
		await tick();
		await p.send('Carga las últimas 5 observaciones');
		expect(p.target.textContent).toContain('≤ 5');
		await p.click('Nueva conversación');
		expect(p.target.textContent).not.toContain('≤ 5');
		expect(enabled.checked).toBe(true);
		await p.send('Carga las últimas 3 observaciones');
		expect(p.target.textContent).toContain('≤ 3');
		expect(ask).not.toHaveBeenCalled();
	} finally {
		localStorage.removeItem('coti.terms.mini.v1');
		await p.close();
	}
});

it('corrige el día y la cantidad antes de confirmar y retoma el PPI original tras cargar ubicaciones', async () => {
	localStorage.setItem('coti.terms.mini.v1', 'accepted');
	const ask = vi.fn(async () => ({}));
	const p = await panel({ label: 'Coti Mini v1', ask });
	try {
		p.target.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
		await tick();
		await p.send('Carga observaciones de ayer');
		await p.send('no, mejor de hoy');
		await p.send('2pm');
		await p.send('sí, solo carga 3');
		expect(p.target.textContent?.replace(/\s+/g, ' ')).toContain('14:00 (America/New_York) · ≤ 3');
		await p.click('Cancelar');
		const obs = p.context.observations[0].observation;
		obs.site.code = 'KBYX';
		obs.site.lat = NaN;
		p.loadSites.mockImplementation(async () => {
			Object.assign(p.sites, { KBYX: { lat: 24.6, lon: -81.7 } });
			p.context.observations.push({ observation: observation('Other', 3) });
			p.context.activeObservationId = 'Other';
		});
		await p.send('abre un ppi de la primera q bajaste');
		await p.click('Confirmar');
		expect(p.onppi).not.toHaveBeenCalled();
		await p.click('Cargar ubicaciones y abrir el PPI');
		await vi.waitFor(() =>
			expect(p.onppi).toHaveBeenCalledWith(expect.objectContaining({ observationId: 'Local' }))
		);
		expect(ask).not.toHaveBeenCalled();
	} finally {
		localStorage.removeItem('coti.terms.mini.v1');
		await p.close();
	}
});

it('separa los ajustes del chat y conserva el borrador al volver', async () => {
	const p = await panel();
	try {
		const settings = p.target.querySelector<HTMLElement>('.preferences')!;
		const chat = p.target.querySelector<HTMLElement>('.conversation')!;
		const input = chat.querySelector('input')!;
		input.value = 'mi borrador';
		input.dispatchEvent(new Event('input'));
		expect(settings.hidden).toBe(true);
		await p.click('Ajustes de Coti');
		expect(chat.hidden).toBe(true);
		expect(settings.hidden).toBe(false);
		expect(settings.querySelector('input[type=date]')).toBeTruthy();
		await p.click('Volver al chat');
		expect(chat.hidden).toBe(false);
		expect(input.value).toBe('mi borrador');
	} finally {
		await p.close();
	}
});

it.each(['finish', 'cancel', 'remove'])(
	'admite mensajes durante una descarga lenta (%s)',
	async (mode) => {
		const p = await panel();
		let release!: () => void;
		catalogDelay = new Promise<void>((resolve) => {
			release = resolve;
		});
		try {
			p.context.observations.push(
				...['Early', 'Later'].map((fileName, i) => ({
					fileName,
					observation: observation(fileName, i)
				}))
			);
			await p.send('Carga observaciones del 2024-12-15 desde las 14:00');
			const input = p.target.querySelector<HTMLInputElement>('.composer input')!;
			expect(input.disabled).toBe(false);
			await p.send('PPI de la primera');
			expect(p.target.textContent).toContain('Al terminar la descarga');
			await p.send('¿Qué es un PPI?');
			expect(p.target.querySelector('[role=log]')?.textContent).toContain('¿Qué es un PPI?');
			expect(p.onppi).not.toHaveBeenCalled();
			if (mode === 'cancel') await p.click('Cancelar');
			if (mode === 'remove') await p.click('Quitar de la cola');
			if (mode === 'finish') {
				input.value = 'otra consulta';
				input.dispatchEvent(new Event('input'));
				await tick();
			}
			release();
			await vi.waitFor(() => expect(p.target.textContent).not.toContain('Al terminar la descarga'));
			if (mode === 'finish') {
				await vi.waitFor(() =>
					expect(p.onppi).toHaveBeenCalledExactlyOnceWith(
						expect.objectContaining({ observationId: 'Early' })
					)
				);
				expect(input.value).toBe('otra consulta');
			} else {
				await vi.waitFor(() => expect(input.value).toBe('PPI de la primera'));
				expect(p.onppi).not.toHaveBeenCalled();
			}
		} finally {
			release();
			catalogDelay = undefined;
			await p.close();
		}
	}
);
