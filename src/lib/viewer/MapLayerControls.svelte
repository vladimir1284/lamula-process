<script lang="ts">
	import { _ } from 'svelte-i18n';
	import { BASE_MAP_IDS, BASE_MAP_LABELS } from '$lib/viewer/baseMaps';
	import type { AccumulateWindowPayload, MapWindowPayload } from '$lib/windows/windowTypes';

	// Layer + base-map controls for the ACTIVE map window, hosted in the app header (not in each
	// window). State stays per-window in `payload`; this only edits the focused window's copy.
	interface Props {
		payload: MapWindowPayload | AccumulateWindowPayload;
		/** NEXRAD Level II only: storm-cell products exist just for that format. */
		isNexradL2: boolean;
		/** A radial-velocity channel is open (VAD barbs need it). */
		hasVelocity: boolean;
		maxRangeKm: number;
	}
	let { payload: anyPayload, isNexradL2, hasVelocity, maxRangeKm }: Props = $props();
	// Accumulate windows have a subset of the map fields; the extra controls are shown only when
	// the field exists.
	const payload = $derived(anyPayload as MapWindowPayload);
	const isMap = $derived('showLightning' in anyPayload);
	const velocityChannel = $derived(hasVelocity);
</script>

<div class="space-y-1">
	<label
		class="flex items-center gap-2 py-1 font-mono text-[11px] text-on-surface hover:text-primary-container"
	>
		<input type="checkbox" bind:checked={payload.showRings} class="accent-primary-container" />
		{$_('window.ringsTitle')}
	</label>
	<label
		class="flex items-center gap-2 py-1 font-mono text-[11px] text-on-surface hover:text-primary-container"
	>
		<input type="checkbox" bind:checked={payload.showLatLonGrid} class="accent-primary-container" />
		{$_('window.latLonGridTitle')}
	</label>
	<label
		class="flex items-center gap-2 py-1 font-mono text-[11px] text-on-surface hover:text-primary-container"
	>
		<input type="checkbox" bind:checked={payload.showRadials} class="accent-primary-container" />
		{$_('window.radialsTitle')}
	</label>
	{#if isMap}
		<label
			class="flex items-center gap-2 py-1 font-mono text-[11px] text-on-surface hover:text-primary-container"
			title={$_('window.lightningTitle')}
		>
			<input
				type="checkbox"
				bind:checked={payload.showLightning}
				class="accent-primary-container"
			/>
			{$_('window.lightningTitle')}
		</label>
		<label
			class="flex items-center gap-2 py-1 font-mono text-[11px] text-on-surface"
			title={$_('window.satelliteTitle')}
		>
			<span class="flex-1">{$_('window.satelliteTitle')}</span>
			<select
				bind:value={payload.satellite}
				class="rounded border border-outline-variant bg-surface-container px-1 py-0.5 text-[11px]"
			>
				<option value="off">{$_('window.satelliteOff')}</option>
				<option value="ir">{$_('window.satelliteIr')}</option>
				<option value="vis">{$_('window.satelliteVis')}</option>
			</select>
		</label>
		{#if isMap && payload.satellite !== 'off'}
			<label class="flex items-center gap-2 py-1 font-mono text-[11px] text-on-surface-variant">
				<span class="material-symbols-outlined text-[14px] text-primary-container">opacity</span>
				<input
					type="range"
					min="0.1"
					max="1"
					step="0.05"
					bind:value={payload.satelliteOpacity}
					class="h-1 flex-1 accent-primary-container"
				/>
			</label>
		{/if}
	{/if}
	{#if isMap}
		<label
			class={[
				'flex items-center gap-2 py-1 font-mono text-[11px]',
				isNexradL2
					? 'text-on-surface hover:text-primary-container'
					: 'text-on-surface-variant opacity-50'
			]}
			title={isNexradL2 ? $_('window.stormTitle') : $_('window.stormNotNexrad')}
		>
			<input
				type="checkbox"
				bind:checked={payload.showStormCells}
				disabled={!isNexradL2}
				class="accent-primary-container"
			/>
			{$_('window.stormTitle')}
		</label>
		<label
			class={[
				'flex items-center gap-2 py-1 font-mono text-[11px]',
				velocityChannel
					? 'text-on-surface hover:text-primary-container'
					: 'text-on-surface-variant opacity-50'
			]}
			title={velocityChannel ? $_('window.vadBarbsTitle') : $_('window.vadBarbsNoVelocity')}
		>
			<input
				type="checkbox"
				bind:checked={payload.showVadBarbs}
				disabled={!velocityChannel}
				class="accent-primary-container"
			/>
			{$_('window.vadBarbsTitle')}
		</label>
	{/if}
	<label
		class="flex items-center gap-2 py-1 font-mono text-[11px] text-on-surface hover:text-primary-container"
		title={$_('window.siteMarkerTitle')}
	>
		<input type="checkbox" bind:checked={payload.showSiteMarker} class="accent-primary-container" />
		{$_('window.siteMarkerAbbr')}
	</label>
	<label
		class="flex items-center gap-2 py-1 font-mono text-[11px] text-on-surface hover:text-primary-container"
		title={$_('window.cutGuideTitle')}
	>
		<input type="checkbox" bind:checked={payload.showCutGuide} class="accent-primary-container" />
		{$_('window.cutGuideAbbr')}
	</label>
	{#if isMap}
		<label
			class="flex items-center gap-2 py-1 font-mono text-[11px] text-on-surface hover:text-primary-container"
			title={$_('window.cutPanelsTitle')}
		>
			<input
				type="checkbox"
				bind:checked={payload.showCutPanels}
				class="accent-primary-container"
			/>
			{$_('window.cutPanelsAbbr')}
		</label>
		{#if payload.showCutPanels}
			<label
				class="flex items-center gap-2 py-1 font-mono text-[11px] text-on-surface hover:text-primary-container"
				title={$_('window.cutMaxProjectionTitle')}
			>
				<input
					type="checkbox"
					bind:checked={payload.cutMaxProjection}
					class="accent-primary-container"
				/>
				{$_('window.cutMaxProjectionAbbr')}
			</label>
			{#if !payload.cutMaxProjection}
				<label
					class="flex h-7 items-center gap-1 rounded border border-outline-variant bg-surface-container-lowest px-2"
					title={$_('window.nsPositionTitle')}
				>
					<span class="font-mono text-[9px] text-on-surface-variant"
						>{$_('window.readout.nsPosition')}</span
					>
					<input
						type="number"
						step="0.1"
						min={-maxRangeKm}
						max={maxRangeKm}
						class="w-14 border-none bg-transparent p-0 font-mono text-[11px] text-primary-container focus:ring-0"
						bind:value={payload.nsPositionKm}
					/>
					<span class="font-mono text-[9px] text-on-surface-variant">km</span>
				</label>
				<label
					class="flex h-7 items-center gap-1 rounded border border-outline-variant bg-surface-container-lowest px-2"
					title={$_('window.ewPositionTitle')}
				>
					<span class="font-mono text-[9px] text-on-surface-variant"
						>{$_('window.readout.ewPosition')}</span
					>
					<input
						type="number"
						step="0.1"
						min={-maxRangeKm}
						max={maxRangeKm}
						class="w-14 border-none bg-transparent p-0 font-mono text-[11px] text-primary-container focus:ring-0"
						bind:value={payload.ewPositionKm}
					/>
					<span class="font-mono text-[9px] text-on-surface-variant">km</span>
				</label>
			{/if}
		{/if}
	{/if}
	<label
		class="flex h-7 items-center gap-1 font-mono text-[10px] text-on-surface-variant"
		title={$_('window.baseMapTitle')}
	>
		<span class="material-symbols-outlined text-[14px] text-primary-container">map</span>
		<select
			bind:value={payload.baseMap}
			class="min-w-0 flex-1 rounded border border-outline-variant bg-surface-container-lowest px-1 text-on-surface focus:border-primary-container focus:outline-none"
		>
			<option value="off">{$_(BASE_MAP_LABELS.off)}</option>
			{#each BASE_MAP_IDS as id (id)}
				<option value={id}>{$_(BASE_MAP_LABELS[id])}</option>
			{/each}
		</select>
	</label>
	<label
		class="flex h-7 items-center gap-1 font-mono text-[10px] text-on-surface-variant"
		title={$_('window.opacityTitle')}
	>
		<span class="material-symbols-outlined text-[14px] text-primary-container">opacity</span>
		<input
			type="range"
			min="0"
			max="1"
			step="0.05"
			bind:value={payload.dataOpacity}
			class="h-1 flex-1 accent-primary-container"
		/>
	</label>
</div>
