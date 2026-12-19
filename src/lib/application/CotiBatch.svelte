<script lang="ts">
	import { batchSlot, resolveTarget, type BatchSlot, type Ppi } from './cotiTarget';
	import type { Observation } from '../domain/types';
	import { cotiLocation } from './cotiLocation';
	import type { SiteDataStore } from '../platform/siteData';
	import { devModel, ModelRateLimit } from './cotiClient';
	import { batchPolicy, createCotiTools, type Trace } from './cotiTools';
	import { tick } from 'svelte';
	import { version } from './cotiPrompt';
	import { containsLocation, parseDecision, type Proposal } from './cotiModel';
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
		model?: { label: string; ask: (message: string, pendingDate: string) => Promise<unknown> };
	} = $props();
	let localDate = $state('2024-12-15');
	let from = $state('14:00');
	let controller = $state<AbortController>();
	let done = $state(0);
	let total = $state(0);
	let batchItems = $state.raw<BatchSlot[]>([]);
	let catalogFor = $state('');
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
	let previous = $state('');
	const used = new Set<string>();

	let draft = $state('');
	let pendingDate = $state('');
	let messages = $state<{ user: boolean; text: string }[]>([]);
	let log = $state<HTMLDivElement>();

	function say(text: string, user = false) {
		messages.push({ user, text });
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
				return { date, from };
			},
			canOpen: () => !pendingDate && !loadingSites,
			load: async (batch, continuing) => {
				localDate = batch.date;
				from = batch.from;
				if (!continuing) previous = '';
				return run();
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
		if (status === 'missing') say($_('coti.needBatch'));
		if (status === 'invalid' || status === 'busy') say($_('coti.unknown'));
		if (status === 'failed' && !failure) say($_('coti.failed'));
	}

	let enabled = $state(false);
	let thinking = $state(false);
	let proposal = $state.raw<Proposal>();
	let pinned = $state.raw<Observation>();
	let lastInference = $state('');
	async function chat() {
		if (!draft.trim() || controller || thinking || proposal) return;
		const message = draft.trim();
		say(draft.trim(), true);
		draft = '';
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
			try {
				const decision = parseDecision(await model.ask(message, pendingDate));
				outcome = decision.kind;
				switch (decision.kind) {
					case 'answer':
						say(decision.text);
						break;
					case 'askTime':
						pendingDate = decision.date;
						say(decision.date + ' · ' + $_('coti.askTime'));
						break;
					case 'reset':
						pendingDate = '';
						say($_('coti.reset'));
						break;
					default:
						pinned = decision.kind === 'ppi' ? locate(decision, state) : undefined;
						if (decision.kind !== 'ppi' || pinned) proposal = decision;
				}
			} catch (error) {
				if (error instanceof ModelRateLimit) {
					outcome = 'HTTP 429';
					say($_('coti.modelLimit'));
				} else say($_('coti.modelError'));
			} finally {
				lastInference =
					version + ' · ' + outcome + ' · ' + Math.round(performance.now() - start) + ' ms';
				thinking = false;
			}
			return;
		}
		const action = interpretCoti(message, pendingDate);
		switch (action.kind) {
			case 'askTime':
				pendingDate = action.date;
				say(action.date + ' · ' + $_('coti.askTime'));
				return;
			case 'load':
			case 'next':
			case 'ppi':
			case 'list':
			case 'unknown':
				void dispatch(action);
				return;
			case 'reset':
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
		pendingDate = '';
		say($_('coti.search') + ' KBYX · ' + localDate + ' · ' + from);
		const task = new AbortController();
		controller = task;
		const search = localDate + 'T' + from;
		if (search !== previous) used.clear();
		previous = search;
		done = total = 0;
		catalogFor = failure = '';
		batchItems = [];
		empty = cancelled = false;
		try {
			const { scans } = await planNexradBatch(
				{
					...batchPolicy,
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
		} catch {
			if (!task.signal.aborted) failure = $_('coti.failed');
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
		catalogFor = '';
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
		failure = catalogFor = '';
		if (result.kind === 'noKey') {
			failure = $_('coti.noKey');
			return false;
		}
		if (result.kind === 'catalog') {
			catalogFor = obs.id;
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
		loadingSites = true;
		try {
			await loadSites();
			catalogFor = '';
			say($_('coti.loadedSites'));
		} catch {
			say($_('coti.siteError'));
		} finally {
			loadingSites = false;
		}
	}
</script>

{#if open}
	<aside
		aria-label={$_('coti.title')}
		class="glass-panel fixed top-16 right-3 z-[900] max-h-[calc(100vh-5rem)] w-[min(27rem,95vw)] overflow-auto rounded-xl shadow-xl"
	>
		<header
			class="flex items-center justify-between border-b border-outline-variant bg-surface-container-high px-4 py-2"
		>
			<strong class="flex items-center gap-2"
				><img src="/coti.png" alt="" width="40" height="40" />{$_('coti.title')}</strong
			>
			<button aria-label={$_('common.close')} onclick={onclose}>×</button>
		</header>
		<div class="grid gap-4 p-5 text-sm">
			{#if model}
				<label
					><input
						type="checkbox"
						disabled={thinking || !!controller || !!proposal}
						bind:checked={enabled}
					/>
					{model.label} · {$_('coti.modelNotice')}</label
				>
			{/if}
			<div role="log" bind:this={log} class="grid max-h-48 gap-2 overflow-y-auto">
				<p>{$_('coti.help')}</p>
				{#each messages as message}
					<p
						class="max-w-[90%] rounded-lg bg-surface-container-high px-3 py-2 break-words"
						class:justify-self-end={message.user}
					>
						<strong>{message.user ? $_('coti.you') : 'Coti'}</strong> · {message.text}
					</p>
				{/each}
			</div>
			{#if catalogFor && !proposal && !thinking && !controller}
				<button disabled={loadingSites} onclick={addSites}>{$_('coti.loadSites')}</button>
			{/if}
			<form
				class="flex gap-2"
				onsubmit={(event) => {
					event.preventDefault();
					chat();
				}}
			>
				<input
					class="min-w-0 flex-1 rounded border p-2"
					aria-label={$_('coti.send')}
					placeholder={pendingDate ? '14:00' : $_('coti.example')}
					bind:value={draft}
					disabled={thinking || !!proposal || !!controller}
					maxlength="400"
				/>
				<button type="submit" disabled={thinking || !!proposal || !!controller || !draft.trim()}
					>{$_('coti.send')}</button
				>
			</form>
			{#if thinking}<p role="status">{$_('coti.thinking')}</p>{/if}
			{#if proposal}
				<div class="rounded border p-3">
					<p>
						{#if proposal.kind === 'ppi' && pinned}
							{$_('coti.' + (proposal.target ?? 'first'))} · {pinned.site.code || pinned.site.name} ·
							{pinned.timestamp} · {$_('coti.' + (proposal.product ?? 'dBZ'))} · {proposal.elevation ===
							undefined
								? $_('coti.lowest')
								: proposal.elevation + '°'}
						{:else}{$_('coti.' + proposal.kind)}{proposal.kind === 'list' ? '' : ' · KBYX'}{/if}
						{#if proposal.kind === 'load'}
							· {proposal.date} · {proposal.from} (America/New_York){/if}
					</p>
					<button
						onclick={() => {
							const action = proposal;
							proposal = undefined;
							void dispatch(action, pinned);
							pinned = undefined;
						}}>{$_('coti.confirm')}</button
					>
					<button
						onclick={() => {
							proposal = undefined;
							pinned = undefined;
						}}>{$_('coti.cancel')}</button
					>
				</div>
			{/if}
			<p>{$_('coti.description')}</p>
			<form
				class="flex flex-wrap items-end gap-3"
				onsubmit={(event) => {
					event.preventDefault();
					void dispatch(
						previous === localDate + 'T' + from && done && !pendingDate
							? { kind: 'next' }
							: { kind: 'load', date: localDate, from }
					);
				}}
			>
				<label class="grid gap-1"
					>{$_('coti.date')}<input
						class="rounded border p-2"
						type="date"
						required
						bind:value={localDate}
						disabled={thinking || !!proposal || !!controller}
					/></label
				>
				<label class="grid gap-1"
					>{$_('coti.time')}<input
						class="rounded border p-2"
						type="time"
						required
						bind:value={from}
						disabled={thinking || !!proposal || !!controller}
					/></label
				>
				{#if controller}
					<button type="button" onclick={() => controller?.abort()}>{$_('coti.cancel')}</button>
				{:else}
					<button disabled={thinking || !!proposal} type="submit"
						>{previous === localDate + 'T' + from && done
							? $_('coti.next')
							: $_('coti.load')}</button
					>
				{/if}
			</form>
			<div aria-live="polite">
				{#if controller && !total}{$_('coti.search')}{/if}
				{#if total}
					<progress class="w-full" max={total} value={done}></progress>
					{$_('coti.ready')}
					{done} / {total}
				{/if}
				{#if empty}{$_('coti.empty')}{/if}
				{#if cancelled}{$_('coti.cancelled')}{/if}
				{#if failure}<p role="alert">{failure}</p>{/if}
			</div>
			{#if (batchItems.length || activeId) && !controller && !thinking && !proposal}
				<div class="flex flex-wrap gap-3">
					<button onclick={() => void dispatch({ kind: 'list' })}>{$_('coti.list')}</button>
					{#each ['first', 'second', 'last', 'active', 'back', 'forward'] as position}
						<button onclick={() => void dispatch({ kind: 'ppi', target: position })}
							>{$_('coti.' + position)}</button
						>
					{/each}
				</div>
			{/if}
		</div>
		{#if import.meta.env.DEV}
			<details class="p-4 text-xs">
				<summary class="cursor-pointer">{$_('coti.inspector')} ({traces.length})</summary>
				<button
					disabled={thinking || !!controller}
					onclick={() => {
						tools.clear();
						lastInference = '';
					}}>{$_('coti.clear')}</button
				>
				<p>{lastInference}</p>
				<ol class="max-h-40 overflow-auto font-mono">
					{#each traces as event}
						<li>#{event.id} · {event.tool} · {event.status} · {event.ms} ms</li>
					{/each}
				</ol>
			</details>
		{/if}
	</aside>
{/if}

<style>
	button {
		cursor: pointer;
		padding: 0.55rem 0.8rem;
		border: 1px solid currentColor;
		border-radius: 0.4rem;
	}
	button:hover {
		text-decoration: underline;
	}
</style>
