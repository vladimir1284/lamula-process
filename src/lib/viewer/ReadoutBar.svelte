<script lang="ts" module>
	export interface ReadoutItem {
		label: string;
		value: string;
		/** The sampled value itself, shown heavier than its context. */
		strong?: boolean;
	}
</script>

<script lang="ts">
	interface Props {
		items: ReadoutItem[];
		/** Shown while there is nothing under the cursor. */
		hint: string;
		/** Split into two rows when the window is narrow. Set it when `items` can exceed three. */
		wrapNarrow?: boolean;
		/** Size columns by content instead of equally. Only for items that do not change as the
		 * cursor moves, otherwise the columns would jitter. */
		fitContent?: boolean;
	}

	let { items, hint, wrapNarrow = false, fitContent = false }: Props = $props();
</script>

<!-- The height depends only on the window width, never on the content: a bar that grew with a
	long value would resize the map above it on every mouse move. -->
<div class="readout border-t border-lm-border bg-lm-surface">
	<div
		class="bar"
		class:wrap-narrow={wrapNarrow}
		style:--cols={items.length}
		style:--cols-narrow={wrapNarrow ? Math.ceil(items.length / 2) : items.length}
		style:--col-max={fitContent ? 'auto' : '1fr'}
	>
		{#each items as item (item.label)}
			<div class="min-w-0 self-center px-2">
				<p class="truncate text-lm-caption text-lm-text-muted">{item.label}</p>
				<p
					class={`truncate text-lm-text ${item.strong ? 'text-lm-label leading-[14px] font-semibold' : 'text-lm-caption'}`}
					title={item.value}
				>
					{item.value}
				</p>
			</div>
		{:else}
			<p class="col-span-full line-clamp-2 self-center px-2 text-lm-caption text-lm-text-muted">
				{hint}
			</p>
		{/each}
	</div>
</div>

<style>
	.readout {
		container-type: inline-size;
		flex-shrink: 0;
	}
	.bar {
		display: grid;
		height: 44px;
		overflow: hidden;
		grid-auto-rows: minmax(0, 1fr);
		grid-template-columns: repeat(var(--cols), minmax(0, var(--col-max)));
	}
	@container (max-width: 559px) {
		.bar.wrap-narrow {
			height: 80px;
			grid-template-columns: repeat(var(--cols-narrow), minmax(0, var(--col-max)));
		}
	}
</style>
