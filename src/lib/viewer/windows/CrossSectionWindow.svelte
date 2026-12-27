<script lang="ts">
	import type { ChannelRef } from '$lib/pipeline';
	import { eastWestLine, northSouthLine } from '$lib/products';
	import type { Scan } from '$lib/domain/types';
	import type { Observation } from '$lib/domain/types';
	import type { PaletteBook } from '$lib/platform';
	import { paletteForMoment } from '$lib/platform';
	import { formatDistanceM, formatAltitudeM, formatReading, type UnitSystem } from '$lib/units';
	import { momentUnit, effectiveBeamWidth } from '$lib/domain';
	import {
		CrossSectionPanel,
		WindowNotices,
		ZoomControl,
		exportMapToCanvas,
		flattenOnBlack,
		downloadCanvasAsPng,
		buildExportFilename,
		composeSideBySide
	} from '$lib/viewer';
	import type { CrossSectionReadout } from '$lib/viewer/CrossSectionPanel.svelte';
	import {
		windowStore,
		isPanelHidden,
		type RadarWindow,
		type CrossSectionWindowPayload,
		type MapWindowPayload
	} from '$lib/windows';
	import { _ } from '$lib/i18n';

	interface Props {
		win: RadarWindow;
		observation: Observation | null;
		channels: ChannelRef[];
		book: PaletteBook;
		unitSystem: UnitSystem;
		effectiveSiteAltM: number;
		onEditScale: (paletteKey: string) => void;
	}

	let { win, observation, channels, book, unitSystem, effectiveSiteAltM, onEditScale }: Props =
		$props();

	const payload = $derived(win.payload as CrossSectionWindowPayload);

	const sourceMap = $derived(windowStore.find(payload.sourceMapWindowId));
	const sourceClosed = $derived(!sourceMap);
	const sourceChannel = $derived(
		sourceMap ? channels[(sourceMap.payload as MapWindowPayload).channelIndex]?.channel : undefined
	);

	let lastScans: Scan[] | null = null;
	const scans = $derived.by((): Scan[] | null => {
		if (!sourceChannel || sourceChannel.scans.length === 0) return lastScans;
		return (lastScans = sourceChannel.scans);
	});

	const palette = $derived(paletteForMoment(book, sourceChannel?.moment ?? 'dBZ'));

	// The cut's coverage wedge always depends on beam width (see CrossSectionPanel's elevPadDeg) --
	// warn whenever the source channel's parser didn't supply a real value.
	const beamWidth = $derived(effectiveBeamWidth(sourceChannel));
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

	function maxRangeM(sc: Scan[]): number {
		return Math.max(...sc.map((s) => s.rangeToFirstGateM + (s.numGates - 1) * s.gateLengthM));
	}

	function presetCutLine(orientation: 'EW' | 'NS'): CrossSectionWindowPayload['line'] {
		if (!scans) return null;
		const half = maxRangeM(scans);
		return orientation === 'EW' ? eastWestLine(0, half) : northSouthLine(0, half);
	}

	let readout = $state<CrossSectionReadout | null>(null);
	let panelRef: ReturnType<typeof CrossSectionPanel> | undefined = $state();
	let showExportMenu = $state(false);
	let zoom = $state(1);

	async function exportCurrentImage(mode: 'both' | 'product') {
		const filename = buildExportFilename([
			observation?.site.name,
			observation?.timestamp,
			'CROSS_LINE',
			sourceChannel?.moment,
			mode === 'both' ? 'ambos' : undefined
		]);
		const canvas = panelRef?.getCanvas();
		if (!canvas) return;
		if (mode === 'both') {
			const map = windowStore.getInstanceApi(payload.sourceMapWindowId)?.getMap?.();
			if (map) {
				const mapCanvas = await exportMapToCanvas(map as Parameters<typeof exportMapToCanvas>[0]);
				downloadCanvasAsPng(composeSideBySide(mapCanvas, flattenOnBlack(canvas)), filename);
				return;
			}
		}
		downloadCanvasAsPng(flattenOnBlack(canvas), filename);
	}
</script>

<div class="flex h-full flex-col">
	<div
		class="flex flex-wrap items-center gap-2 border-b border-lm-border bg-lm-surface px-2 py-1.5"
		style:display={isPanelHidden(win, 'tools') ? 'none' : null}
	>
		<span class="text-lm-caption tracking-[0.6px] text-lm-text-muted uppercase"
			>{$_('window.crossSectionTitle')}</span
		>
		{#if sourceClosed}
			<span
				class="rounded-lm-sm bg-lm-late-soft px-2 py-0.5 text-lm-label font-semibold text-lm-text"
			>
				{$_('window.sourceClosedFrozen')}
			</span>
		{/if}
		<button
			type="button"
			class="flex h-7 items-center gap-1 rounded-lm-sm border border-lm-border bg-lm-surface px-2 text-lm-caption text-lm-text-muted hover:bg-lm-surface-muted hover:text-lm-text disabled:opacity-40"
			disabled={sourceClosed || !scans}
			onclick={() => (payload.line = presetCutLine('EW'))}
		>
			<span class="material-symbols-outlined text-[14px]">swap_horiz</span>
			{$_('window.eastWest')}
		</button>
		<button
			type="button"
			class="flex h-7 items-center gap-1 rounded-lm-sm border border-lm-border bg-lm-surface px-2 text-lm-caption text-lm-text-muted hover:bg-lm-surface-muted hover:text-lm-text disabled:opacity-40"
			disabled={sourceClosed || !scans}
			onclick={() => (payload.line = presetCutLine('NS'))}
		>
			<span class="material-symbols-outlined text-[14px]">swap_vert</span>
			{$_('window.northSouth')}
		</button>
		{#if payload.line}
			<button
				type="button"
				class="flex h-7 items-center gap-1 rounded-lm-sm border border-lm-border bg-lm-surface px-2 text-lm-caption text-lm-text-muted hover:bg-lm-surface-muted hover:text-lm-text"
				onclick={() => (payload.line = null)}
			>
				<span class="material-symbols-outlined text-[14px]">restart_alt</span>
				{$_('window.redo')}
			</button>
		{/if}
		<label
			class="flex h-7 items-center gap-1 rounded-lm-sm border border-lm-border bg-lm-surface-muted px-2"
		>
			<span class="text-lm-caption text-lm-text-muted">{$_('window.maxAltitude')}</span>
			<input
				type="number"
				step="1"
				class="w-10 border-none bg-transparent p-0 text-lm-caption text-lm-text"
				bind:value={payload.maxHeightKm}
			/>
			<span class="text-lm-caption text-lm-text-muted">km</span>
		</label>
		<label
			class="flex h-7 items-center gap-1 text-lm-caption text-lm-text-muted"
			title={$_('window.smoothTitle')}
		>
			<input type="checkbox" bind:checked={payload.smooth} class="accent-lm-accent" />
			{$_('window.smoothAbbr')}
		</label>
		<ZoomControl {zoom} onZoom={(z) => (zoom = z)} />
		<div class="ml-auto">
			<WindowNotices {notices} />
		</div>
		<button
			type="button"
			class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lm-sm border border-lm-border bg-lm-surface text-lm-text-muted hover:bg-lm-surface-muted hover:text-lm-text"
			onclick={() => onEditScale(sourceChannel?.moment ?? 'dBZ')}
			aria-label={$_('window.editScale')}
			title={$_('window.editScale')}
		>
			<span class="material-symbols-outlined text-[14px]">palette</span>
		</button>
		<div class="relative">
			<button
				type="button"
				class="flex h-7 w-7 items-center justify-center rounded-lm-sm border border-lm-border bg-lm-surface text-lm-text-muted hover:bg-lm-surface-muted hover:text-lm-text"
				onclick={() => (showExportMenu = !showExportMenu)}
				aria-haspopup="true"
				aria-expanded={showExportMenu}
				aria-label={$_('window.exportImage')}
				title={$_('window.exportImage')}
			>
				<span class="material-symbols-outlined text-[14px]">download</span>
			</button>
			{#if showExportMenu}
				<ul
					role="menu"
					class="absolute top-full right-0 z-50 mt-1 min-w-44 rounded-lm-md border border-lm-border bg-lm-surface py-1 shadow-lm-float"
				>
					<li>
						<button
							class="flex w-full items-center gap-2 px-3 py-2 text-left text-lm-caption text-lm-text hover:bg-lm-surface-muted"
							onclick={() => {
								showExportMenu = false;
								exportCurrentImage('both');
							}}
						>
							<span class="material-symbols-outlined text-[14px]">view_column_2</span>
							{$_('window.exportBoth')}
						</button>
					</li>
					<li>
						<button
							class="flex w-full items-center gap-2 px-3 py-2 text-left text-lm-caption text-lm-text hover:bg-lm-surface-muted"
							onclick={() => {
								showExportMenu = false;
								exportCurrentImage('product');
							}}
						>
							<span class="material-symbols-outlined text-[14px]">image</span>
							{$_('window.exportProductOnly')}
						</button>
					</li>
				</ul>
			{/if}
		</div>
	</div>

	<div class="flex min-h-0 flex-1 flex-col bg-lm-canvas">
		{#if scans && payload.line}
			<CrossSectionPanel
				bind:this={panelRef}
				{scans}
				{palette}
				line={payload.line}
				maxHeightM={payload.maxHeightKm * 1000}
				siteAltM={effectiveSiteAltM}
				beamWidthDeg={beamWidth.deg}
				markEndpoints={true}
				{unitSystem}
				smooth={payload.smooth}
				{zoom}
				onZoomChange={(z) => (zoom = z)}
				onreadout={(r) => (readout = r)}
			/>
		{:else}
			<p class="px-4 text-center text-lm-caption text-lm-text-muted">
				{$_('window.emptyCrossSection')}
			</p>
		{/if}
	</div>

	<div class="grid grid-cols-3 gap-px border-t border-lm-border bg-lm-surface">
		{#if readout}
			<div class="bg-lm-surface p-2">
				<p class="text-lm-caption text-lm-text-muted">{$_('window.readout.distanceAB')}</p>
				<p class="text-lm-caption text-lm-text">{formatDistanceM(readout.distanceM, unitSystem)}</p>
			</div>
			<div class="bg-lm-surface p-2">
				<p class="text-lm-caption text-lm-text-muted">{$_('window.readout.altitude')}</p>
				<p class="text-lm-caption text-lm-text">{formatAltitudeM(readout.heightM, unitSystem)}</p>
			</div>
			<div class="bg-lm-surface p-2">
				<p class="text-lm-caption text-lm-text-muted">{$_('window.readout.value')}</p>
				<p class="text-lm-label font-semibold text-lm-text">
					{readout.sample?.value == null
						? '—'
						: formatReading(
								readout.sample.value,
								momentUnit(sourceChannel?.moment ?? 'dBZ'),
								unitSystem
							)}
				</p>
			</div>
		{:else}
			<div class="col-span-3 bg-lm-surface p-2">
				<p class="text-lm-caption text-lm-text-muted">
					{$_('window.hoverHintCrossSection')}
				</p>
			</div>
		{/if}
	</div>
</div>
