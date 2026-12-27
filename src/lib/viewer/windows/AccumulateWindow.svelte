<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import type { ChannelRef } from '$lib/pipeline';
	import { buildAccumFrames, deriveAccumulateOptionsFromPayload } from '$lib/pipeline';
	import type { TimeSpan } from '$lib/domain';
	import { effectiveBeamWidth } from '$lib/domain';
	import { computeAccumulate, type ProductResult } from '$lib/products';
	import type { PaletteBook, OverlayLineColor } from '$lib/platform';
	import { paletteForMoment } from '$lib/platform';
	import { formatDistanceM, formatReading, type UnitSystem } from '$lib/units';
	import { standardOverlays } from '$lib/overlays';
	import { BASE_MAP_IDS, BASE_MAP_LABELS } from '$lib/viewer/baseMaps';
	import {
		PpiMap,
		ScaleLegend,
		WindowNotices,
		exportMapToCanvas,
		downloadCanvasAsPng,
		buildExportFilename
	} from '$lib/viewer';
	import type { Readout } from '$lib/viewer/readout';
	import {
		windowStore,
		isPanelHidden,
		type RadarWindow,
		type AccumulateWindowPayload
	} from '$lib/windows';
	import { catalogLabel } from '$lib/windows/productCatalog';
	import { _ } from '$lib/i18n';

	interface Props {
		win: RadarWindow;
		timeSpan: TimeSpan | null;
		channels: ChannelRef[];
		book: PaletteBook;
		unitSystem: UnitSystem;
		site: { lon: number; lat: number } | null;
		effectiveSiteAltM: number;
		/** Shared line style for rings/radials, live from Settings -- see
		 * `platform/settingsStore.ts`'s `overlayLineColor`/`overlayLineWidthPx`/etc. */
		overlayLineColor: OverlayLineColor;
		overlayLineWidthPx: number;
		ringsDashed: boolean;
		radialsDashed: boolean;
		gridDashed: boolean;
		ringsStepKm: number;
		radialsStepDeg: number;
		/** Whether the known-sites seed has been merged into this browser's site-data store --
		 * lets the missing-site prompt offer "load known network" instead of just "set location"
		 * when the seed hasn't run yet. */
		knownSitesLoaded: boolean;
		onOpenLocationEditor: () => void;
		onLoadKnownSites: () => void;
		onEditScale: (paletteKey: string) => void;
	}

	let {
		win,
		timeSpan,
		channels,
		book,
		unitSystem,
		site,
		effectiveSiteAltM,
		overlayLineColor,
		overlayLineWidthPx,
		ringsDashed,
		radialsDashed,
		gridDashed,
		ringsStepKm,
		radialsStepDeg,
		knownSitesLoaded,
		onOpenLocationEditor,
		onLoadKnownSites,
		onEditScale
	}: Props = $props();

	const payload = $derived(win.payload as AccumulateWindowPayload);
	const overlays = standardOverlays();

	const channel = $derived(channels[payload.channelIndex]?.channel);
	const paletteKey = 'ACCUMULATE';
	const palette = $derived(paletteForMoment(book, paletteKey));
	const productTitle = $derived($_(catalogLabel('ACCUMULATE')));

	// Accumulate always brackets by beam height -- warn whenever the channel's parser didn't
	// supply a real beam width.
	const beamWidth = $derived(effectiveBeamWidth(channel));
	const notices = $derived(
		beamWidth.inferred
			? [
					{
						id: 'beam-width-inferred',
						message: $_('window.beamWidthInferredNotice', { values: { value: beamWidth.deg } })
					}
				]
			: []
	);
	const accumOpts = $derived(
		deriveAccumulateOptionsFromPayload(payload, beamWidth.deg, effectiveSiteAltM)
	);

	const frames = $derived.by(() =>
		timeSpan && channel ? buildAccumFrames(timeSpan, channel.moment) : []
	);

	// `computeAccumulate` throws when no frame has any scan for the chosen moment -- a real runtime
	// state (loaded TimeSpan doesn't carry this moment at all), not a bug, so it's caught, not let
	// propagate.
	const result: ProductResult | null = $derived.by(() => {
		if (frames.length === 0) return null;
		try {
			return computeAccumulate(frames, accumOpts);
		} catch {
			return null;
		}
	});

	let readout = $state<Readout | null>(null);
	let ppiMapRef: ReturnType<typeof PpiMap> | undefined = $state();

	onMount(() => {
		windowStore.setInstanceApi(win.id, { getMap: () => ppiMapRef?.getMap() });
	});
	onDestroy(() => windowStore.setInstanceApi(win.id, null));

	function fmt(n: number | null | undefined, digits = 1): string {
		return n === null || n === undefined ? '—' : n.toFixed(digits);
	}

	async function exportCurrentImage() {
		const first = timeSpan?.observations[0];
		const filename = buildExportFilename([
			first?.site.name,
			first?.timestamp,
			'ACCUMULATE',
			channel?.moment
		]);
		const map = ppiMapRef?.getMap();
		if (map) downloadCanvasAsPng(await exportMapToCanvas(map), filename);
	}
</script>

<div class="flex h-full flex-col">
	<!-- Toolbar: channel + accumulation params + base map/overlay controls. -->
	<div
		class="flex flex-wrap items-center gap-2 border-b border-lm-border bg-lm-surface px-2 py-1.5"
		style:display={isPanelHidden(win, 'tools') ? 'none' : null}
	>
		<span class="text-lm-caption tracking-[0.6px] text-lm-text-muted uppercase">{productTitle}</span
		>
		<label
			class="flex h-7 items-center gap-1 rounded-lm-sm border border-lm-border bg-lm-surface-muted px-2"
		>
			<span class="text-lm-caption text-lm-text-muted">{$_('window.readout.channel')}</span>
			<select
				class="border-none bg-transparent p-0 text-lm-caption text-lm-text"
				bind:value={payload.channelIndex}
			>
				{#each channels as ref (ref.index)}
					<option value={ref.index}>{ref.channel.moment} ({ref.channel.scans.length})</option>
				{/each}
			</select>
		</label>

		<label
			class="flex h-7 items-center gap-1 rounded-lm-sm border border-lm-border bg-lm-surface-muted px-2"
		>
			<span class="text-lm-caption text-lm-text-muted">{$_('window.readout.base')}</span>
			<input
				type="number"
				step="0.5"
				class="w-10 border-none bg-transparent p-0 text-lm-caption text-lm-text"
				bind:value={payload.bottomKm}
			/>
			<span class="text-lm-caption text-lm-text-muted">km</span>
		</label>
		<label
			class="flex h-7 items-center gap-1 rounded-lm-sm border border-lm-border bg-lm-surface-muted px-2"
		>
			<span class="text-lm-caption text-lm-text-muted">{$_('window.readout.top')}</span>
			<input
				type="number"
				step="0.5"
				class="w-10 border-none bg-transparent p-0 text-lm-caption text-lm-text"
				bind:value={payload.topKm}
			/>
			<span class="text-lm-caption text-lm-text-muted">km</span>
		</label>
		<label
			class="flex h-7 items-center gap-1 rounded-lm-sm border border-lm-border bg-lm-surface-muted px-2"
		>
			<span class="text-lm-caption text-lm-text-muted">{$_('window.readout.interval')}</span>
			<input
				type="number"
				step="1"
				min="1"
				class="w-10 border-none bg-transparent p-0 text-lm-caption text-lm-text"
				bind:value={payload.intervalMin}
			/>
			<span class="text-lm-caption text-lm-text-muted">min</span>
		</label>
		<label
			class="flex h-7 items-center gap-1 rounded-lm-sm border border-lm-border bg-lm-surface-muted px-2"
		>
			<span class="text-lm-caption text-lm-text-muted">Z-R A</span>
			<input
				type="number"
				step="10"
				class="w-12 border-none bg-transparent p-0 text-lm-caption text-lm-text"
				bind:value={payload.zrA}
			/>
		</label>
		<label
			class="flex h-7 items-center gap-1 rounded-lm-sm border border-lm-border bg-lm-surface-muted px-2"
		>
			<span class="text-lm-caption text-lm-text-muted">Z-R B</span>
			<input
				type="number"
				step="0.1"
				class="w-12 border-none bg-transparent p-0 text-lm-caption text-lm-text"
				bind:value={payload.zrB}
			/>
		</label>

		{#if site}
			<label
				class="flex h-7 items-center gap-1 text-lm-caption text-lm-text-muted"
				title={$_('window.baseMapTitle')}
			>
				<span class="material-symbols-outlined text-[14px] text-lm-text-muted">map</span>
				<select
					bind:value={payload.baseMap}
					class="rounded-lm-sm border border-lm-border bg-lm-surface-muted px-1 text-lm-text focus:border-lm-accent focus:outline-none"
				>
					<option value="off">{$_(BASE_MAP_LABELS.off)}</option>
					{#each BASE_MAP_IDS as id (id)}
						<option value={id}>{$_(BASE_MAP_LABELS[id])}</option>
					{/each}
				</select>
			</label>
			<label
				class="flex h-7 items-center gap-1 text-lm-caption text-lm-text-muted"
				title={$_('window.opacityTitle')}
			>
				<span class="material-symbols-outlined text-[14px] text-lm-text-muted">opacity</span>
				<input
					type="range"
					min="0"
					max="1"
					step="0.05"
					bind:value={payload.dataOpacity}
					class="h-1 w-14 accent-lm-accent"
				/>
			</label>
			<label
				class="flex h-7 items-center gap-1 text-lm-caption text-lm-text-muted"
				title={$_('window.ringsTitle')}
			>
				<input type="checkbox" bind:checked={payload.showRings} class="accent-lm-accent" />
				{$_('window.ringsAbbr')}
			</label>
			<label
				class="flex h-7 items-center gap-1 text-lm-caption text-lm-text-muted"
				title={$_('window.radialsTitle')}
			>
				<input type="checkbox" bind:checked={payload.showRadials} class="accent-lm-accent" />
				{$_('window.radialsAbbr')}
			</label>
			<label
				class="flex h-7 items-center gap-1 text-lm-caption text-lm-text-muted"
				title={$_('window.scaleTitle')}
			>
				<input type="checkbox" bind:checked={payload.showScale} class="accent-lm-accent" />
				{$_('window.scaleAbbr')}
			</label>
			<label
				class="flex h-7 items-center gap-1 text-lm-caption text-lm-text-muted"
				title={$_('window.siteMarkerTitle')}
			>
				<input type="checkbox" bind:checked={payload.showSiteMarker} class="accent-lm-accent" />
				{$_('window.siteMarkerAbbr')}
			</label>
			<label
				class="flex h-7 items-center gap-1 text-lm-caption text-lm-text-muted"
				title={$_('window.cutGuideTitle')}
			>
				<input type="checkbox" bind:checked={payload.showCutGuide} class="accent-lm-accent" />
				{$_('window.cutGuideAbbr')}
			</label>
		{/if}

		<div class="ml-auto flex items-center gap-2">
			{#if payload.showScale}
				<ScaleLegend {palette} unit={result?.unit} />
			{/if}
			<WindowNotices {notices} />
			<button
				type="button"
				class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lm-sm border border-lm-border bg-lm-surface text-lm-text-muted hover:bg-lm-surface-muted hover:text-lm-text"
				onclick={() => onEditScale(paletteKey)}
				aria-label={$_('window.editScale')}
				title={$_('window.editScale')}
			>
				<span class="material-symbols-outlined text-[14px]">palette</span>
			</button>
			<button
				type="button"
				class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lm-sm border border-lm-border bg-lm-surface text-lm-text-muted hover:bg-lm-surface-muted hover:text-lm-text"
				onclick={exportCurrentImage}
				aria-label={$_('window.exportImage')}
				title={$_('window.exportImage')}
			>
				<span class="material-symbols-outlined text-[14px]">download</span>
			</button>
		</div>
	</div>

	<!-- Map. -->
	<div class="relative min-h-0 flex-1 overflow-hidden bg-black">
		{#if !timeSpan}
			<div class="flex h-full flex-col items-center justify-center gap-3 px-4 text-center">
				<span class="material-symbols-outlined text-[32px] text-lm-text-muted">upload_file</span>
				<p class="max-w-xs text-lm-body-sm text-lm-text-muted">
					{$_('window.noTimeSpanAccumulate')}
				</p>
			</div>
		{:else if !site}
			<div class="flex h-full flex-col items-center justify-center gap-3 px-4 text-center">
				<span class="material-symbols-outlined text-[32px] text-lm-late">wrong_location</span>
				<p class="max-w-xs text-lm-body-sm text-lm-text-muted">
					{$_('window.noSitePosition')}
					<span class="text-lm-text">{productTitle}</span>.
				</p>
				<div class="flex gap-2">
					{#if !knownSitesLoaded}
						<button
							class="flex h-9 items-center gap-2 rounded-lm-sm bg-lm-primary px-3 text-lm-caption text-lm-on-primary transition-all hover:opacity-90 active:scale-95"
							onclick={onLoadKnownSites}
						>
							<span class="material-symbols-outlined text-[16px]">public</span>
							{$_('settings.sites.loadKnown')}
						</button>
					{/if}
					<button
						class={[
							'flex h-9 items-center gap-2 rounded-lm-sm px-3 text-lm-caption transition-all active:scale-95',
							knownSitesLoaded
								? 'bg-lm-primary text-lm-on-primary hover:opacity-90'
								: 'border border-lm-border text-lm-text hover:bg-lm-surface-muted'
						]}
						onclick={onOpenLocationEditor}
					>
						<span class="material-symbols-outlined text-[16px]">add_location_alt</span>
						{$_('window.defineLocation')}
					</button>
				</div>
			</div>
		{:else if result}
			<PpiMap
				bind:this={ppiMapRef}
				scan={result.scan}
				{palette}
				{site}
				baseMap={payload.baseMap}
				dataOpacity={payload.dataOpacity}
				showRings={payload.showRings}
				showRadials={payload.showRadials}
				{overlayLineColor}
				{overlayLineWidthPx}
				{ringsDashed}
				{radialsDashed}
				{gridDashed}
				{ringsStepKm}
				{radialsStepDeg}
				showSiteMarker={payload.showSiteMarker}
				showCutGuide={payload.showCutGuide}
				extraLayers={overlays}
				{unitSystem}
				drawEnabled={false}
				presetLine={null}
				pointSelectEnabled={false}
				azimuthSelectEnabled={false}
				azimuthDeg={null}
				statsSelectEnabled={false}
				onreadout={(r) => (readout = r)}
			/>
		{/if}
	</div>

	<!-- Readout bar. -->
	<div
		class="grid grid-cols-3 gap-px border-t border-lm-border bg-lm-surface sm:grid-cols-6"
		style:display={isPanelHidden(win, 'readout') ? 'none' : null}
	>
		{#if readout}
			<div class="bg-lm-surface p-2">
				<p class="text-lm-caption text-lm-text-muted">{$_('window.readout.lat')}</p>
				<p class="text-lm-caption text-lm-text">{fmt(readout.lat, 4)}°</p>
			</div>
			<div class="bg-lm-surface p-2">
				<p class="text-lm-caption text-lm-text-muted">{$_('window.readout.lon')}</p>
				<p class="text-lm-caption text-lm-text">{fmt(readout.lon, 4)}°</p>
			</div>
			<div class="bg-lm-surface p-2">
				<p class="text-lm-caption text-lm-text-muted">{$_('window.readout.azimuth')}</p>
				<p class="text-lm-caption text-lm-text">{fmt(readout.azimuthDeg)}°</p>
			</div>
			<div class="bg-lm-surface p-2">
				<p class="text-lm-caption text-lm-text-muted">{$_('window.readout.range')}</p>
				<p class="text-lm-caption text-lm-text">{formatDistanceM(readout.rangeM, unitSystem)}</p>
			</div>
			<div class="bg-lm-surface p-2">
				<p class="text-lm-caption text-lm-text-muted">{$_('window.readout.value')}</p>
				<p class="text-lm-label font-semibold text-lm-text">
					{readout.value === null
						? '—'
						: formatReading(readout.value, result?.unit ?? '', unitSystem)}
				</p>
			</div>
			<div class="bg-lm-surface p-2">
				<p class="text-lm-caption text-lm-text-muted">{$_('window.readout.status')}</p>
				<p class="text-lm-caption text-lm-text">
					{readout.flag && readout.flag !== 'ok' ? readout.flag : 'ok'}
				</p>
			</div>
		{:else}
			<div class="col-span-3 bg-lm-surface p-2 sm:col-span-6">
				<p class="text-lm-caption text-lm-text-muted">
					{$_('window.hoverHintMap')}
				</p>
			</div>
		{/if}
	</div>
</div>
