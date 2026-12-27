<script lang="ts">
	import type { Snippet } from 'svelte';
	import { _ } from '$lib/i18n';

	interface Props {
		open: boolean;
		title?: string;
		/** Material symbol shown next to the title. The location pin is what every modal used
		 * before this was a prop, so it stays the default. */
		icon?: string;
		maxWidthClass?: string;
		onclose: () => void;
		children: Snippet;
	}

	let {
		open,
		title,
		icon = 'edit_location',
		maxWidthClass = 'max-w-2xl',
		onclose,
		children
	}: Props = $props();

	function onKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') onclose();
	}
</script>

<svelte:window onkeydown={open ? onKeydown : undefined} />

{#if open}
	<div class="fixed inset-0 z-[9999] flex items-center justify-center p-3">
		<button
			class="absolute inset-0 cursor-default border-0 bg-lm-scrim"
			onclick={onclose}
			aria-label={$_('common.close')}
		></button>
		<div
			class="relative max-h-[90vh] w-full border border-lm-border bg-lm-surface shadow-lm-float {maxWidthClass} overflow-auto rounded-lm-panel shadow-lm-float"
			role="dialog"
			aria-modal="true"
			aria-label={title}
		>
			{#if title}
				<div
					class="flex items-center justify-between border-b border-lm-border bg-lm-surface px-4 py-2.5"
				>
					<span class="flex items-center gap-2 text-lm-label text-lm-text-muted">
						<span class="material-symbols-outlined text-[18px] text-lm-text-muted">{icon}</span>
						{title}
					</span>
					<button
						class="text-lm-text-muted transition-colors hover:text-lm-text"
						onclick={onclose}
						aria-label={$_('common.close')}
					>
						<span class="material-symbols-outlined text-[20px]">close</span>
					</button>
				</div>
			{/if}
			<div class="p-3">
				{@render children()}
			</div>
		</div>
	</div>
{/if}
