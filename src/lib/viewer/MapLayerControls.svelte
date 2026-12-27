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
	<label class="flex items-center gap-2 py-1 text-lm-caption text-lm-text hover:text-lm-text">
		<input type="checkbox" bind:checked={payload.showRings} class="accent-lm-accent" />
		{$_('window.ringsTitle')}
	</label>
	<label class="flex items-center gap-2 py-1 text-lm-caption text-lm-text hover:text-lm-text">
		<input type="checkbox" bind:checked={payload.showLatLonGrid} class="accent-lm-accent" />
		{$_('window.latLonGridTitle')}
	</label>
	<label class="flex items-center gap-2 py-1 text-lm-caption text-lm-text hover:text-lm-text">
		<input type="checkbox" bind:checked={payload.showRadials} class="accent-lm-accent" />
		{$_('window.radialsTitle')}
	</label>
	{#if isMap}
		<label
			class="flex items-center gap-2 py-1 text-lm-caption text-lm-text hover:text-lm-text"
			title={$_('window.lightningTitle')}
		>
			<input type="checkbox" bind:checked={payload.showLightning} class="accent-lm-accent" />
			{$_('window.lightningTitle')}
		</label>
		<label
			class="flex items-center gap-2 py-1 text-lm-caption text-lm-text"
			title={$_('window.satelliteTitle')}
		>
			<span class="flex-1">{$_('window.satelliteTitle')}</span>
			<select
				bind:value={payload.satellite}
				class="rounded-lm-sm border border-lm-border bg-lm-surface px-1 py-0.5 text-lm-caption"
			>
				<option value="off">{$_('window.satelliteOff')}</option>
				<option value="ir">{$_('window.satelliteIr')}</option>
				<option value="vis">{$_('window.satelliteVis')}</option>
			</select>
		</label>
		{#if isMap && payload.satellite !== 'off'}
			<label class="flex items-center gap-2 py-1 text-lm-caption text-lm-text-muted">
				<span class="material-symbols-outlined text-[14px] text-lm-text-muted">opacity</span>
				<input
					type="range"
					min="0.1"
					max="1"
					step="0.05"
					bind:value={payload.satelliteOpacity}
					class="h-1 flex-1 accent-lm-accent"
				/>
			</label>
		{/if}
	{/if}
	{#if isMap}
		<label
			class={[
				'flex items-center gap-2 py-1 text-lm-caption',
				isNexradL2 ? 'text-lm-text hover:text-lm-text' : 'text-lm-text-muted opacity-50'
			]}
			title={isNexradL2 ? $_('window.stormTitle') : $_('window.stormNotNexrad')}
		>
			<input
				type="checkbox"
				bind:checked={payload.showStormCells}
				disabled={!isNexradL2}
				class="accent-lm-accent"
			/>
			{$_('window.stormTitle')}
		</label>
		<label
			class={[
				'flex items-center gap-2 py-1 text-lm-caption',
				velocityChannel ? 'text-lm-text hover:text-lm-text' : 'text-lm-text-muted opacity-50'
			]}
			title={velocityChannel ? $_('window.vadBarbsTitle') : $_('window.vadBarbsNoVelocity')}
		>
			<input
				type="checkbox"
				bind:checked={payload.showVadBarbs}
				disabled={!velocityChannel}
				class="accent-lm-accent"
			/>
			{$_('window.vadBarbsTitle')}
		</label>
	{/if}
	<label
		class="flex items-center gap-2 py-1 text-lm-caption text-lm-text hover:text-lm-text"
		title={$_('window.siteMarkerTitle')}
	>
		<input type="checkbox" bind:checked={payload.showSiteMarker} class="accent-lm-accent" />
		{$_('window.siteMarkerAbbr')}
	</label>
	<label
		class="flex items-center gap-2 py-1 text-lm-caption text-lm-text hover:text-lm-text"
		title={$_('window.cutGuideTitle')}
	>
		<input type="checkbox" bind:checked={payload.showCutGuide} class="accent-lm-accent" />
		{$_('window.cutGuideAbbr')}
	</label>
	{#if isMap}
		<label
			class="flex items-center gap-2 py-1 text-lm-caption text-lm-text hover:text-lm-text"
			title={$_('window.cutPanelsTitle')}
		>
			<input type="checkbox" bind:checked={payload.showCutPanels} class="accent-lm-accent" />
			{$_('window.cutPanelsAbbr')}
		</label>
		{#if payload.showCutPanels}
			<label
				class="flex items-center gap-2 py-1 text-lm-caption text-lm-text hover:text-lm-text"
				title={$_('window.cutMaxProjectionTitle')}
			>
				<input type="checkbox" bind:checked={payload.cutMaxProjection} class="accent-lm-accent" />
				{$_('window.cutMaxProjectionAbbr')}
			</label>
			{#if !payload.cutMaxProjection}
				<label
					class="flex h-7 items-center gap-1 rounded-lm-sm border border-lm-border bg-lm-surface-muted px-2"
					title={$_('window.nsPositionTitle')}
				>
					<span class="text-lm-caption text-lm-text-muted">{$_('window.readout.nsPosition')}</span>
					<input
						type="number"
						step="0.1"
						min={-maxRangeKm}
						max={maxRangeKm}
						class="w-14 border-none bg-transparent p-0 text-lm-caption text-lm-text"
						bind:value={payload.nsPositionKm}
					/>
					<span class="text-lm-caption text-lm-text-muted">km</span>
				</label>
				<label
					class="flex h-7 items-center gap-1 rounded-lm-sm border border-lm-border bg-lm-surface-muted px-2"
					title={$_('window.ewPositionTitle')}
				>
					<span class="text-lm-caption text-lm-text-muted">{$_('window.readout.ewPosition')}</span>
					<input
						type="number"
						step="0.1"
						min={-maxRangeKm}
						max={maxRangeKm}
						class="w-14 border-none bg-transparent p-0 text-lm-caption text-lm-text"
						bind:value={payload.ewPositionKm}
					/>
					<span class="text-lm-caption text-lm-text-muted">km</span>
				</label>
			{/if}
		{/if}
	{/if}
	<label
		class="flex h-7 items-center gap-1 text-lm-caption text-lm-text-muted"
		title={$_('window.baseMapTitle')}
	>
		<span class="material-symbols-outlined text-[14px] text-lm-text-muted">map</span>
		<select
			bind:value={payload.baseMap}
			class="min-w-0 flex-1 rounded-lm-sm border border-lm-border bg-lm-surface-muted px-1 text-lm-text focus:border-lm-accent focus:outline-none"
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
			class="h-1 flex-1 accent-lm-accent"
		/>
	</label>
</div>
