<script lang="ts">
	interface Props {
		zoom: number;
		onZoom: (zoom: number) => void;
		min?: number;
		max?: number;
		step?: number;
	}

	let { zoom, onZoom, min = 0.5, max = 4, step = 0.25 }: Props = $props();

	function clamp(z: number): number {
		return Math.min(max, Math.max(min, z));
	}
</script>

<div
	class="flex h-7 shrink-0 items-center gap-1 rounded-lm-sm border border-lm-border bg-lm-surface-muted px-1"
	title="Zoom"
>
	<button
		type="button"
		class="flex h-5 w-5 items-center justify-center rounded-lm-sm text-lm-text-muted hover:bg-lm-surface-muted hover:text-lm-text disabled:opacity-30"
		disabled={zoom <= min}
		aria-label="Reducir zoom"
		onclick={() => onZoom(clamp(zoom - step))}
	>
		<span class="material-symbols-outlined text-[14px]">remove</span>
	</button>
	<button
		type="button"
		class="w-11 shrink-0 text-center text-lm-caption text-lm-text-muted hover:text-lm-text"
		title="Restablecer zoom"
		onclick={() => onZoom(1)}
	>
		{Math.round(zoom * 100)}%
	</button>
	<button
		type="button"
		class="flex h-5 w-5 items-center justify-center rounded-lm-sm text-lm-text-muted hover:bg-lm-surface-muted hover:text-lm-text disabled:opacity-30"
		disabled={zoom >= max}
		aria-label="Aumentar zoom"
		onclick={() => onZoom(clamp(zoom + step))}
	>
		<span class="material-symbols-outlined text-[14px]">add</span>
	</button>
</div>
