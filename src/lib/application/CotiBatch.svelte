<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import { batchSlot, resolveTarget, type BatchSlot, type Ppi } from './cotiTarget';
	import type { Observation } from '../domain/types';
	import { cotiLocation } from './cotiLocation';
	import type { SiteDataStore } from '../platform/siteData';
	import { devModel, ModelRateLimit } from './cotiClient';
	import { batchPolicy, createCotiTools, type Trace } from './cotiTools';
	import { tick } from 'svelte';
	import { version } from './cotiPrompt';
	import {
		containsLocation,
		parseDecision,
		parseRepair,
		type PpiBlock,
		type Proposal
	} from './cotiModel';
	import { reviseBatch } from './cotiContext';
	import type { Batch } from './cotiTools';
	import { interpretCoti } from './cotiChat';

	import { _ } from '$lib/i18n';
	import type { ScanPick } from '$lib/viewer/windows/scanPick';
	import { planNexradBatch } from './nexradBatch';
	import { loadBatch, selectPpi, type ObservationActor } from './loadBatch';

	let {
		open,
		actor,
		onclose,
		sites,
		activeId,
		loadSites,
		editSite,
		onppi,
		onlist,
		model = devModel
	}: {
		open: boolean;
		actor: ObservationActor;
		onclose: () => void;
		sites: SiteDataStore;
		activeId: string | null;
		loadSites: () => Promise<void>;
		editSite: (id: string) => void;
		onppi: (pick: ScanPick) => void;
		onlist: () => void;
		model?: {
			label: string;
			ask: (
				message: string,
				pendingDate: string,
				report?: (id: string) => void,
				block?: PpiBlock
			) => Promise<unknown>;
		};
	} = $props();
	const defaultDate = '2024-12-15';
	const defaultFrom = '14:00';
	let localDate = $state(defaultDate);
	let from = $state(defaultFrom);
	let controller = $state<AbortController>();
	let done = $state(0);
	let total = $state(0);
	let batchItems = $state.raw<BatchSlot[]>([]);
	let pendingMap = $state.raw<{ action: Ppi; observation: WeakRef<Observation> }>();
	let loadingSites = $state(false);
	function snapshot() {
		const { observations, activeObservationId } = actor.getSnapshot().context;
		return { open: observations.map((e) => e.observation), activeObservationId };
	}
	function locate(action: Ppi, state = snapshot()) {
		const result = resolveTarget(state.open, batchItems, state.activeObservationId, action.target);
		if (!result.obs)
			failure =
				$_('coti.' + (result.closed ? 'missing' : 'range')) +
				' · ' +
				$_('coti.ready') +
				' ' +
				result.count;
		return result.obs;
	}
	let failure = $state('');
	let empty = $state(false);
	let cancelled = $state(false);
	let lastBatch = $state.raw<Batch>();
	let latest = $state(false);
	let limit = $state<number>(batchPolicy.limit);
	let pendingLimit = $state<number>();
	let previous = $state('');
	const used = new SvelteSet<string>();

	let draft = $state('');
	let queued = $state('');
	let pendingDate = $state('');
	type Rating = 'helpful' | 'unhelpful';
	type Turn = {
		session: string;
		seq: number;
		saved: Promise<boolean>;
		rating: Rating | null;
		saving: boolean;
		error: boolean;
	};
	let messages = $state<{ user: boolean; text: string; turn?: Turn }[]>([]);
	let log = $state<HTMLDivElement>();

	const localReview =
		import.meta.env.DEV &&
		typeof window !== 'undefined' &&
		['localhost', '127.0.0.1'].includes(window.location.hostname);
	const preview = import.meta.env.COTI_PREVIEW;
	const canRecord = localReview || preview;
	const historyUrl = preview ? '/api/coti/feedback' : '/api/coti/local-history';
	const mini = $derived(model?.label === 'Coti Mini v1');
	const termsKey = $derived(mini ? 'coti.terms.mini.v1' : 'coti.terms.v2');
	function hasAccepted() {
		try {
			return localStorage.getItem(termsKey) === 'accepted';
		} catch {
			return false;
		}
	}
	let accepted = $state(hasAccepted());
	function setTerms(value: boolean) {
		accepted = value;
		try {
			if (value) localStorage.setItem(termsKey, 'accepted');
			else localStorage.removeItem(termsKey);
		} catch {
			/* Keep the choice in memory when storage is unavailable. */
		}
		if (!value) {
			settings = false;
			lastBatch = undefined;
			proposal = undefined;
			pendingDate = '';
			pendingLimit = undefined;
			session = '';
			enabled = false;
		}
	}
	let session = $state('');
	let seq = 0;
	let historyError = $state(false);
	function record(role: 'user' | 'coti' | 'event', text: string) {
		if (!accepted || !canRecord || !session) return;
		const event = {
			session,
			seq: ++seq,
			mode: enabled && model ? (mini ? 'mini' : 'openrouter') : 'local',
			role,
			text
		};
		const saved = fetch(historyUrl, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(event),
			keepalive: true
		})
			.then((response) => {
				if (response.status !== 204 && session === event.session) historyError = true;
				return response.status === 204;
			})
			.catch(() => {
				if (session === event.session) historyError = true;
				return false;
			});
		return { session: event.session, seq: event.seq, saved };
	}
	async function rate(turn: Turn, choice: Rating) {
		if (turn.saving || turn.session !== session || !accepted) return;
		turn.saving = true;
		turn.error = false;
		const rating = turn.rating === choice ? null : choice;
		try {
			if (!(await turn.saved)) throw Error('history');
			if (turn.session !== session || !accepted) return;
			const result = await fetch(historyUrl, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ op: 'rate', session, seq: turn.seq, rating }),
				keepalive: true
			});
			if (result.status !== 204) throw Error('rating');
			turn.rating = rating;
		} catch {
			turn.error = true;
		} finally {
			turn.saving = false;
		}
	}

	function say(text: string, user = false) {
		const entry = record(user ? 'user' : 'coti', text);
		const turn: Turn | undefined = user
			? entry
				? { ...entry, rating: null, saving: false, error: false }
				: undefined
			: messages.at(-1)?.turn;
		messages.push({ user, text, turn });
		void tick().then(() => {
			if (log) log.scrollTop = log.scrollHeight;
		});
	}

	let traces = $state<Trace[]>([]);
	const tools = createCotiTools(
		{
			previous: () => {
				if (!previous || pendingDate || !used.size) return;
				const [date, from] = previous.split('T');
				return { date, from, latest, limit };
			},
			canOpen: () => !pendingDate && !loadingSites,
			load: async (batch, continuing) => {
				latest = batch.latest ?? false;
				limit = batch.limit ?? batchPolicy.limit;
				localDate = batch.date;
				from = batch.from;
				if (!continuing) previous = '';
				const result = await run();
				if (result === 'ok') lastBatch = batch;
				return result;
			},
			list: () => onlist(),
			canList: () => snapshot().open.length > 0,
			ppi: showPpi
		},
		(events) => (traces = events)
	);

	async function dispatch(input: unknown, pinned?: Observation) {
		failure = '';
		const status = await tools.execute(input, pinned);
		record('event', 'tool · ' + status + ' · ' + JSON.stringify(input));
		// Wait until execute has released its lock and the complete batch is available.
		if (queued && !controller) {
			const message = queued;
			queued = '';
			if (status === 'ok' && open && accepted) {
				await processMessage(message);
			} else if (!draft) {
				draft = message;
				say($_('coti.returnedDraft'));
			} else {
				say($_('coti.notSent') + ' ' + message);
			}
		}
		if (status === 'missing') say($_('coti.needBatch'));
		if (status === 'invalid' || status === 'busy') say($_('coti.unknown'));
		if (status === 'failed' && !failure) say($_('coti.failed'));
	}

	let settings = $state(false);
	let enabled = $state(false);
	let hybrid = $state(true);
	let thinking = $state(false);
	let proposal = $state.raw<Proposal>();
	let pinned = $state.raw<Observation>();
	let lastInference = $state('');
	let messageInput = $state<HTMLInputElement>();
	function newConversation() {
		if (thinking || controller || loadingSites) return;
		settings = false;
		if (session) session = crypto.randomUUID();
		seq = 0;
		historyError = false;
		messages = [];
		queued = draft = pendingDate = previous = '';
		proposal = pinned = lastBatch = undefined;
		pendingLimit = undefined;
		localDate = defaultDate;
		from = defaultFrom;
		limit = batchPolicy.limit;
		latest = empty = cancelled = false;
		done = total = 0;
		batchItems = [];
		used.clear();
		pendingMap = undefined;
		failure = lastInference = '';
		tools.clear();
		void tick().then(() => messageInput?.focus());
	}

	function immediate(message: string) {
		// i18n-ignore User input patterns, never rendered.
		if (/^(?:progreso|estado|¿?(?:cu[aá]ntas van|c[oó]mo va(?: la descarga)?)[?]?)$/i.test(message))
			return total ? $_('coti.progress') + ' ' + done + ' / ' + total : $_('coti.search');
		const action = interpretCoti(message);
		switch (action.kind) {
			case 'help':
			case 'timeHelp':
			case 'locationHelp':
			case 'elevationHelp':
			case 'explain':
				return $_('coti.' + action.kind);
		}
	}
	const blocked = $derived(loadingSites || thinking || (!!proposal && proposal.kind !== 'load'));
	const canSend = $derived(!!draft.trim() && !blocked && (!queued || !!immediate(draft.trim())));
	function chat() {
		if (!accepted || !canSend) return;
		const message = draft.trim();
		draft = '';
		if (controller) {
			const reply = immediate(message);
			if (reply) {
				say(message, true);
				say(reply);
			} else {
				queued = message;
			}
			return;
		}
		void processMessage(message);
	}

	async function processMessage(message: string) {
		say(message, true);
		if (pendingMap && /^(?:hazlo|adelante|carga las ubicaciones)[.!]?$/i.test(message)) {
			await addSites();
			return;
		}
		pendingMap = undefined;
		const revision = reviseBatch(
			message,
			proposal?.kind === 'load' ? proposal : pendingDate ? undefined : lastBatch
		);
		if (revision) {
			proposal = revision;
			record('event', 'revision · ' + JSON.stringify(revision));
			return;
		}
		if (proposal) {
			say($_('coti.editLoad'));
			return;
		}
		if (enabled && model) {
			if (containsLocation(message)) {
				say($_('coti.locationHelp'));
				return;
			}
			thinking = true;
			const state = snapshot();
			failure = '';
			const start = performance.now();
			let outcome = 'failed';
			let used = '';
			try {
				const local =
					mini && hybrid
						? interpretCoti(message, pendingDate, new Date(), pendingLimit)
						: undefined;
				if (local && local.kind !== 'unknown') {
					used = 'Local · ';
					if (local.kind === 'ppi') local.target ??= batchItems.length ? 'first' : 'active';
					switch (local.kind) {
						case 'explain':
						case 'timeHelp':
						case 'locationHelp':
						case 'help':
						case 'elevationHelp':
							outcome = local.kind;
							say($_('coti.' + local.kind));
							return;
					}
				}
				const decision =
					local && local.kind !== 'unknown'
						? local
						: parseDecision(await model.ask(message, pendingDate, (id) => (used = id + ' · ')));
				outcome = decision.kind;
				switch (decision.kind) {
					case 'answer':
						say(decision.text);
						break;
					case 'askTime':
						pendingLimit = 'limit' in decision ? decision.limit : undefined;
						pendingDate = decision.date;
						say(decision.date + ' · ' + $_('coti.askTime'));
						break;
					case 'reset':
						pendingLimit = undefined;
						pendingDate = '';
						say($_('coti.reset'));
						break;
					default: {
						pinned = decision.kind === 'ppi' ? locate(decision, state) : undefined;
						if (decision.kind !== 'ppi') {
							proposal = decision;
							break;
						}
						if (!pinned) break;
						const { pick, available } = selectPpi(pinned, decision);
						if (pick) {
							proposal = decision;
							break;
						}
						const angles = [...available[decision.product ?? 'dBZ']].sort((a, b) => a - b);
						if (!angles.length || decision.elevation === undefined || angles.length > 32) {
							showPpi(decision, pinned);
							break;
						}
						const block: PpiBlock = {
							reason: 'elevationUnavailable',
							requested: decision,
							available: angles
						};
						record('event', block.reason);
						say(
							$_('coti.blockedAngle') +
								' ' +
								decision.elevation +
								'°. ' +
								$_('coti.options') +
								' ' +
								angles.map((n) => n + '°').join(', ')
						);
						const repair = parseRepair(
							await model.ask(message, pendingDate, (id) => (used = id + ' · '), block),
							block
						);
						outcome = 'repair · ' + repair.kind;
						if (repair.kind === 'answer') say(repair.text);
						else if (snapshot().open.includes(pinned)) proposal = repair;
						else failure = $_('coti.missing');
					}
				}
			} catch (error) {
				if (error instanceof ModelRateLimit) {
					outcome = 'HTTP 429';
					say($_('coti.modelLimit'));
				} else say($_('coti.modelError'));
			} finally {
				lastInference =
					used +
					(mini ? 'mini-v1' : version) +
					' · ' +
					outcome +
					' · ' +
					Math.round(performance.now() - start) +
					' ms';
				record('event', lastInference);
				thinking = false;
			}
			return;
		}
		const action = interpretCoti(message, pendingDate, new Date(), pendingLimit);
		record('event', action.kind);
		switch (action.kind) {
			case 'askTime':
				pendingLimit = action.limit;
				pendingDate = action.date;
				say(action.date + ' · ' + $_('coti.askTime'));
				return;
			case 'load':
			case 'next':
			case 'ppi':
			case 'list':
				void dispatch(action);
				return;
			case 'unknown':
				if (pendingDate) say(pendingDate + ' · ' + $_('coti.retryTime'));
				else void dispatch(action);
				return;
			case 'reset':
				pendingLimit = undefined;
				pendingDate = '';
				say($_('coti.reset'));
				return;
			case 'help':
			case 'timeHelp':
			case 'locationHelp':
			case 'elevationHelp':
			case 'explain':
				say($_('coti.' + action.kind));
		}
	}

	async function run() {
		if (controller) return 'failed' as const;
		pendingLimit = undefined;
		pendingDate = '';
		say(
			$_('coti.search') +
				' KBYX · ' +
				localDate +
				' · ' +
				(latest ? $_('coti.latest') : from) +
				' · ≤ ' +
				limit
		);
		const task = new AbortController();
		controller = task;
		const search = localDate + 'T' + from;
		if (search !== previous) used.clear();
		previous = search;
		done = total = 0;
		pendingMap = undefined;
		failure = '';
		batchItems = [];
		empty = cancelled = false;
		try {
			const { scans } = await planNexradBatch(
				{
					...batchPolicy,
					latest,
					limit,
					localDate,
					from,
					signal: task.signal
				},
				used
			);
			if (task.signal.aborted) return 'cancelled' as const;
			total = scans.length;
			empty = !total;
			await loadBatch(actor, scans, task.signal, (key, id) => {
				used.add(key);
				const obs = snapshot().open.find((o) => o.id === id);
				if (!obs) throw Error('closed');
				batchItems = [...batchItems, batchSlot(obs)];
				done++;
			});
		} catch (error) {
			if (!task.signal.aborted)
				failure =
					$_(
						!total
							? 'coti.catalogFailed'
							: error instanceof TypeError ||
								  (error instanceof Error && error.message.startsWith('Failed to download'))
								? 'coti.downloadFailed'
								: 'coti.readFailed'
					) +
					' · ' +
					done +
					'/' +
					total;
		} finally {
			cancelled = task.signal.aborted;
			controller = undefined;
			say(
				cancelled
					? $_('coti.cancelled')
					: failure || (empty ? $_('coti.empty') : $_('coti.ready') + ' · ' + done)
			);
			if (done && !cancelled && !failure) onlist();
		}
		if (cancelled) return 'cancelled' as const;
		if (failure) return 'failed' as const;
		return empty ? ('empty' as const) : ('ok' as const);
	}
	function showPpi(action: Ppi, pinned?: Observation) {
		pendingMap = undefined;
		const obs = pinned ?? locate(action);
		if (!obs) return false;
		if (!snapshot().open.includes(obs)) {
			failure = $_('coti.missing');
			return false;
		}
		const { pick, available } = selectPpi(obs, action);
		if (!pick) {
			const options = (['dBZ', 'V'] as const)
				.filter((k) => available[k].size)
				.map(
					(k) =>
						$_('coti.' + k) +
						' ' +
						[...available[k]]
							.sort((a, b) => a - b)
							.map((n) => n + '°')
							.join(', ')
				);
			failure = options.length ? $_('coti.options') + ' ' + options.join(' · ') : $_('coti.noPpi');
			return false;
		}
		const result = cotiLocation(obs.site, sites);
		const { key } = result;
		failure = '';
		if (result.kind === 'noKey') {
			failure = $_('coti.noKey');
			return false;
		}
		if (result.kind === 'catalog') {
			pendingMap = { action, observation: new WeakRef(obs) };
			say(key + ' · ' + $_('coti.catalog'));
			return 'location' as const;
		}
		if (result.kind === 'editor') {
			say(key + ' · ' + $_('coti.editor'));
			editSite(obs.id);
			return 'location' as const;
		}
		say(
			[key, obs.timestamp, $_('coti.' + (action.product ?? 'dBZ')), pick.angleDeg + '°'].join(' · ')
		);
		onppi(pick);
		return true;
	}
	async function addSites() {
		if (!pendingMap || loadingSites || controller || thinking || proposal) return;
		const request = pendingMap;
		loadingSites = true;
		try {
			await loadSites();
			await tick();
		} catch {
			say($_('coti.siteError'));
			return;
		} finally {
			loadingSites = false;
		}
		if (request !== pendingMap) return;
		pendingMap = undefined;
		const observation = request.observation.deref();
		if (!observation || !snapshot().open.includes(observation)) {
			say($_('coti.missing'));
			return;
		}
		say($_('coti.loadedSites'));
		await dispatch(request.action, observation);
	}
</script>

{#if open}
	<aside
		aria-label={$_('coti.title')}
		class="fixed top-16 right-3 z-[900] max-h-[calc(100vh-5rem)] w-[min(27rem,95vw)] overflow-auto rounded-lm-panel border border-lm-border bg-lm-surface shadow-lm-float"
	>
		<header
			class="sticky top-0 z-10 flex items-center gap-1 border-b border-lm-border bg-lm-surface px-3 py-2"
		>
			<img src="/coti.png" alt="" width="34" height="34" />
			<div class="min-w-0 flex-1 leading-tight">
				<strong>{settings ? $_('coti.settings') : 'Coti'}</strong>
				<div class="truncate text-lm-label text-lm-text-muted">
					{$_('coti.radarName')}{session ? ' · ' + $_('coti.recording') : ''}
				</div>
			</div>
			{#if accepted}
				<button
					type="button"
					class="icon"
					title={$_('coti.newConversation')}
					aria-label={$_('coti.newConversation')}
					disabled={thinking || !!controller || loadingSites}
					onclick={newConversation}
					><span aria-hidden="true" class="material-symbols-outlined">add</span></button
				>
				<button
					type="button"
					class="icon"
					title={$_(settings ? 'coti.backChat' : 'coti.settings')}
					aria-label={$_(settings ? 'coti.backChat' : 'coti.settings')}
					aria-expanded={settings}
					onclick={() => (settings = !settings)}
					><span aria-hidden="true" class="material-symbols-outlined"
						>{settings ? 'arrow_back' : 'settings'}</span
					></button
				>
			{/if}
			<button class="icon" aria-label={$_('common.close')} onclick={onclose}
				><span class="material-symbols-outlined" aria-hidden="true">close</span></button
			>
		</header>
		<div class="grid gap-3 p-4 text-lm-body-sm">
			{#if !accepted}
				<h2 class="font-semibold">{$_('coti.termsTitle')}</h2>
				<p>{$_('coti.termsScope')}</p>
				{#if canRecord}<p>{$_('coti.termsHistory')}</p>{/if}
				{#if model}<p>{mini ? $_('coti.termsMini') : $_('coti.termsAI')}</p>{/if}
				{#if typeof window !== 'undefined' && window.location.hostname.endsWith('.trycloudflare.com')}<p
					>
						{$_('coti.termsTunnel')}
					</p>{/if}
				<p>{$_('coti.termsChoice')}</p>
				<div class="flex flex-wrap gap-2">
					<button type="button" class="font-semibold" onclick={() => setTerms(true)}
						>{$_('coti.accept')}</button
					>
					<button type="button" onclick={onclose}>{$_('coti.decline')}</button>
				</div>
			{:else}
				<div hidden={settings} class="conversation">
					{#if historyError}<p role="alert">{$_('coti.historyError')}</p>{/if}
					<div
						role="log"
						bind:this={log}
						class="grid max-h-[min(48vh,26rem)] content-start gap-2 overflow-y-auto"
					>
						{#if !messages.length}<p class="py-3 text-lm-text-muted">
								{$_('coti.greeting')}
							</p>{/if}
						{#each messages as message, i (message)}
							{@const turn = message.turn}
							<p
								class="max-w-[90%] rounded-lm-md bg-lm-surface-muted px-3 py-2 break-words"
								class:outgoing={message.user}
							>
								<span class="sr-only"
									>{message.user ? $_('coti.you') : 'Coti'} ·
								</span>{message.text}
							</p>
							{#if turn && turn.session === session && (!messages[i + 1] || messages[i + 1].user) && (i < messages.length - 1 || !thinking)}
								<div
									class="flex flex-wrap items-center gap-2 text-lm-label"
									role="group"
									aria-label={$_('coti.rate')}
								>
									{#each ['helpful', 'unhelpful'] as const as choice (choice)}
										<button
											type="button"
											class="vote"
											aria-label={$_('coti.' + choice)}
											title={$_('coti.' + choice)}
											aria-pressed={turn.rating === choice}
											disabled={turn.saving}
											onclick={() => rate(turn, choice)}
										>
											<span aria-hidden="true" class="material-symbols-outlined"
												>{choice === 'helpful' ? 'thumb_up' : 'thumb_down'}</span
											>
										</button>
									{/each}
									<span role="status"
										>{turn.error
											? $_('coti.rateError')
											: turn.saving
												? $_('coti.saving')
												: turn.rating
													? $_('coti.rated')
													: ''}</span
									>
								</div>
							{/if}
						{/each}
					</div>
					{#if pendingMap && !proposal && !thinking && !controller}
						<button disabled={loadingSites} onclick={addSites}>{$_('coti.loadSites')}</button>
					{/if}

					{#if thinking}<p role="status">{$_('coti.thinking')}</p>{/if}
					{#if proposal}
						<div class="rounded-lm-sm border p-3">
							<p>
								{#if proposal.kind === 'ppi' && pinned}
									{$_('coti.' + (proposal.target ?? 'first'))} · {pinned.site.code ||
										pinned.site.name} ·
									{pinned.timestamp} · {$_('coti.' + (proposal.product ?? 'dBZ'))} · {proposal.elevation ===
									undefined
										? $_('coti.lowest')
										: proposal.elevation + '°'}
								{:else}{$_(
										proposal.kind === 'load' ? 'coti.proposedLoad' : 'coti.' + proposal.kind
									)}{proposal.kind === 'list' ? '' : ' · KBYX'}{/if}
								{#if proposal.kind === 'load'}
									· {proposal.date} · {proposal.latest ? $_('coti.latest') : proposal.from} (America/New_York)
									· ≤ {proposal.limit ?? batchPolicy.limit}{/if}
							</p>
							<button
								onclick={() => {
									record('event', 'confirmed');
									const action = proposal;
									proposal = undefined;
									void dispatch(action, pinned);
									pinned = undefined;
								}}>{$_('coti.confirm')}</button
							>
							<button
								onclick={() => {
									record('event', 'cancelled');
									if (proposal?.kind === 'load') {
										pendingDate = '';
										pendingLimit = undefined;
									}
									proposal = undefined;
									pinned = undefined;
								}}>{$_('coti.cancel')}</button
							>
						</div>
					{/if}
					{#if controller}<div aria-live="polite" class="flex items-center gap-2">
							{#if total}<progress class="min-w-0 flex-1" max={total} value={done}></progress>{done} /
								{total}{/if}
							<button onclick={() => controller?.abort()}>{$_('coti.cancel')}</button>
						</div>{/if}
					{#if queued}
						<div
							class="flex items-center gap-2 rounded-lm-md bg-lm-surface-muted px-3 py-2 text-lm-label"
							role="status"
						>
							<div class="min-w-0 flex-1">
								<strong>{$_('coti.afterLoad')}</strong>
								<p class="break-words">{queued}</p>
							</div>
							<button
								type="button"
								class="icon"
								aria-label={$_('coti.removeQueued')}
								title={$_('coti.removeQueued')}
								onclick={() => {
									if (!draft) draft = queued;
									queued = '';
									messageInput?.focus();
								}}><span class="material-symbols-outlined" aria-hidden="true">close</span></button
							>
						</div>
					{/if}
					{#if failure && messages.at(-1)?.text !== failure}<p role="alert">{failure}</p>{/if}
					<form
						class="composer flex items-center gap-2 rounded-lm-md border border-lm-border p-1"
						onsubmit={(event) => {
							event.preventDefault();
							chat();
						}}
					>
						<input
							class="min-w-0 flex-1 px-3 py-2 outline-none"
							aria-label={$_('coti.send')}
							placeholder={controller
								? $_('coti.duringLoad')
								: pendingDate
									? '14:00'
									: $_('coti.example')}
							bind:this={messageInput}
							bind:value={draft}
							maxlength="400"
						/>
						<button
							type="submit"
							class="icon send"
							aria-label={$_('coti.send')}
							disabled={!canSend}
							title={$_(controller && !immediate(draft.trim()) ? 'coti.afterLoad' : 'coti.send')}
							><span aria-hidden="true" class="material-symbols-outlined">arrow_upward</span
							></button
						>
					</form>
				</div>
				<div hidden={!settings} class="preferences">
					{#if model}
						<label
							><input
								type="checkbox"
								disabled={loadingSites || thinking || !!controller || !!proposal}
								bind:checked={enabled}
							/>
							{model.label} · {$_('coti.modelNotice')}</label
						>
						{#if mini && enabled}
							<label
								><input
									type="checkbox"
									bind:checked={hybrid}
									disabled={loadingSites || thinking || !!controller || !!proposal}
								/>
								{$_('coti.hybrid')}</label
							>
						{/if}
					{/if}
					{#if canRecord}
						<label
							><input
								type="checkbox"
								checked={!!session}
								disabled={!session && (!!controller || thinking || !!proposal)}
								onchange={(e) => {
									session = e.currentTarget.checked ? crypto.randomUUID() : '';
									seq = 0;
									historyError = false;
								}}
							/>
							{$_(preview ? 'coti.recordServer' : 'coti.record')}</label
						>
						{#if localReview}<button
								type="button"
								onclick={() => window.open('/coti-review', '_blank', 'noopener')}
								class="underline">{$_('coti.review')}</button
							>{/if}
					{/if}
					<p>{$_('coti.description')}</p>
					<form
						class="flex flex-wrap items-end gap-3"
						onsubmit={(event) => {
							event.preventDefault();
							settings = false;
							void dispatch(
								previous === localDate + 'T' + from && done && !pendingDate
									? { kind: 'next' }
									: { kind: 'load', date: localDate, from }
							);
						}}
					>
						<label class="grid gap-1"
							>{$_('coti.date')}<input
								class="rounded-lm-sm border p-2"
								type="date"
								required
								bind:value={localDate}
								disabled={loadingSites || thinking || !!proposal || !!controller}
							/></label
						>
						<label class="grid gap-1"
							>{$_('coti.time')}<input
								class="rounded-lm-sm border p-2"
								type="time"
								required
								bind:value={from}
								disabled={loadingSites || thinking || !!proposal || !!controller}
							/></label
						>
						{#if controller}
							<button type="button" onclick={() => controller?.abort()}>{$_('coti.cancel')}</button>
						{:else}
							<button disabled={loadingSites || thinking || !!proposal} type="submit"
								>{previous === localDate + 'T' + from && done
									? (latest ? $_('coti.earlier') : $_('coti.more')) + ' · ≤ ' + limit
									: $_('coti.load')}</button
							>
						{/if}
					</form>
					{#if (batchItems.length || activeId) && !controller && !thinking && !proposal}
						<div class="shortcuts flex flex-wrap gap-2">
							<button
								onclick={() => {
									settings = false;
									void dispatch({ kind: 'list' });
								}}>{$_('coti.list')}</button
							>
							{#each ['first', 'second', 'last', 'active', 'back', 'forward'] as position (position)}
								<button
									onclick={() => {
										settings = false;
										void dispatch({ kind: 'ppi', target: position });
									}}>{$_('coti.' + position)}</button
								>
							{/each}
						</div>
					{/if}
					<button
						type="button"
						disabled={loadingSites || thinking || !!controller || !!proposal}
						onclick={() => setTerms(false)}>{$_('coti.termsReset')}</button
					>
				</div>
			{/if}
		</div>
		{#if import.meta.env.DEV && accepted}
			<details hidden={!settings} class="p-4 text-lm-label">
				<summary class="cursor-pointer">{$_('coti.inspector')} ({traces.length})</summary>
				<button
					disabled={loadingSites || thinking || !!controller}
					onclick={() => {
						tools.clear();
						lastInference = '';
					}}>{$_('coti.clear')}</button
				>
				<p>{lastInference}</p>
				<ol class="max-h-40 overflow-auto">
					{#each traces as event (event.id)}
						<li>#{event.id} · {event.tool} · {event.status} · {event.ms} ms</li>
					{/each}
				</ol>
			</details>
		{/if}
	</aside>
{/if}

<style>
	.conversation:not([hidden]),
	.preferences:not([hidden]) {
		display: grid;
		min-width: 0;
		gap: 0.85rem;
	}
	.preferences label:has(input[type='checkbox']) {
		display: flex;
		align-items: baseline;
		gap: 0.6rem;
	}
	button {
		cursor: pointer;
		padding: 0.4rem 0.7rem;
		border: 1px solid rgb(var(--lm-border));
		border-radius: var(--lm-radius-sm);
	}
	button:hover:not(:disabled),
	button[aria-pressed='true'] {
		background: rgb(var(--lm-surface-muted));
		color: rgb(var(--lm-text));
	}
	button:disabled {
		opacity: 0.48;
		cursor: default;
	}
	.icon,
	.vote {
		display: inline-grid;
		place-items: center;
		border: none;
		padding: 0;
		border-radius: 50%;
		width: 2.25rem;
		height: 2.25rem;
	}
	.icon span {
		font-size: 21px;
	}
	.vote {
		width: 1.7rem;
		height: 1.7rem;
	}
	.vote span {
		font-size: 15px;
	}
	.outgoing {
		justify-self: end;
		background: rgb(var(--lm-accent-soft));
		color: rgb(var(--lm-text));
	}
	.composer:focus-within {
		border-color: rgb(var(--lm-accent));
	}
	.send {
		background: rgb(var(--lm-primary));
		color: rgb(var(--lm-on-primary));
	}
	/* Outranks the generic button:hover, which would leave light text on a light fill. */
	.send:hover:not(:disabled) {
		background: rgb(var(--lm-primary) / 0.9);
		color: rgb(var(--lm-on-primary));
	}
	.shortcuts button {
		font-size: 0.8rem;
	}
</style>
