<script lang="ts">
	import { _ } from '$lib/i18n';
	import { feedbackStore } from '$lib/feedback';
	import { windowStore } from './windowStore.svelte';
	import { WINDOW_TYPE_ICON } from './windowTypes';

	/** Click a tab: restore if minimized, minimize if it's the focused one (toggle), else focus it. */
	function onClickTab(id: string) {
		const w = windowStore.find(id);
		if (!w) return;
		if (w.minimized) {
			windowStore.restore(id);
		} else if (windowStore.focusedId === id) {
			windowStore.minimize(id);
		} else {
			windowStore.focus(id);
		}
	}
</script>

<div class="flex h-7 shrink-0 items-center gap-1 border-t border-lm-border bg-lm-surface px-2">
	<span class="material-symbols-outlined shrink-0 text-[14px]! text-lm-text-muted"
		>dock_to_bottom</span
	>
	<div class="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
		{#each windowStore.windows as w (w.id)}
			<button
				type="button"
				class="flex h-5 shrink-0 items-center gap-1.5 rounded-lm-sm border px-2 text-lm-caption transition-colors {w.id ===
					windowStore.focusedId && !w.minimized
					? 'border-lm-accent bg-lm-accent-soft text-lm-accent'
					: 'border-lm-border text-lm-text-muted hover:bg-lm-surface-muted hover:text-lm-text'} {w.minimized
					? 'opacity-60'
					: ''}"
				onclick={() => onClickTab(w.id)}
				title={w.minimized ? $_('window.restoreNamed', { values: { title: w.title } }) : w.title}
			>
				<span class="material-symbols-outlined text-[13px]!">{WINDOW_TYPE_ICON[w.type]}</span>
				<span class="max-w-32 truncate">{w.title}</span>
			</button>
		{/each}
		{#if windowStore.windows.length === 0}
			<span class="text-lm-caption text-lm-text-muted">{$_('window.noneOpen')}</span>
		{/if}
	</div>

	{#if feedbackStore.enabled}
		<button
			type="button"
			class="flex h-5 shrink-0 items-center gap-1.5 rounded-lm-sm border border-lm-border px-2 text-lm-caption text-lm-text-muted transition-colors hover:bg-lm-surface-muted hover:text-lm-text"
			onclick={() => feedbackStore.openDialog('mine')}
			title={feedbackStore.unreadReplies > 0
				? $_('feedback.thread.unread')
				: $_('feedback.thread.badge')}
		>
			<span class="material-symbols-outlined text-[13px]!">forum</span>
			{#if feedbackStore.unreadReplies > 0}
				<span class="h-1.5 w-1.5 rounded-full bg-lm-alert-dot"></span>
			{:else if feedbackStore.pending > 0}
				<span class="material-symbols-outlined text-[13px]!">schedule_send</span>
			{/if}
		</button>
	{/if}
</div>
