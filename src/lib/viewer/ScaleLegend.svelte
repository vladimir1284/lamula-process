<script lang="ts">
	import type { Palette } from '$lib/palette/types';

	interface Props {
		palette: Palette;
		unit?: string;
	}

	let { palette, unit }: Props = $props();

	function hex(c: readonly [number, number, number]): string {
		return '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
	}

	// Step lookup (see palette/lookup.ts): each stop is a discrete band, so render one
	// equal-width cell per stop with its threshold beneath.
	let stops = $derived(palette.stops);
</script>

<div class="flex items-center gap-2 overflow-hidden">
	<div class="flex shrink-0 flex-col leading-tight">
		<span class="text-lm-caption tracking-[0.6px] text-lm-text-muted uppercase">{palette.name}</span
		>
		{#if unit}
			<span class="text-lm-caption text-lm-text-muted">{unit}</span>
		{/if}
	</div>
	<div class="flex w-40 min-w-0 flex-col sm:w-56">
		<div class="flex h-2 overflow-hidden rounded-sm border border-lm-border">
			{#each stops as stop, i (i)}
				<div
					class="flex-1"
					style:background-color={hex(stop.color)}
					title={`${stop.value}${stop.caption ? ` · ${stop.caption}` : ''}`}
				></div>
			{/each}
		</div>
		<div class="flex text-lm-caption leading-tight text-lm-text-muted tabular-nums">
			{#each stops as stop, i (i)}
				<span class="flex-1 text-center">
					{i === 0 || i === stops.length - 1 || i % Math.ceil(stops.length / 6) === 0
						? stop.value
						: ''}
				</span>
			{/each}
		</div>
	</div>
</div>
