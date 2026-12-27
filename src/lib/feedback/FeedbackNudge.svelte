<script lang="ts">
	import { _ } from '$lib/i18n';
	import { feedbackStore } from './store.svelte';

	const store = feedbackStore;
</script>

{#if store.nudgeVisible}
	<div
		class="absolute right-3 bottom-10 z-[9000] w-72 rounded-lm-md border border-lm-border bg-lm-surface p-3 shadow-lm-float"
		role="dialog"
		aria-label={$_('feedback.nudge.title')}
	>
		<p class="flex items-center gap-2 text-lm-label text-lm-text">
			<span class="material-symbols-outlined text-[18px]">feedback</span>
			{$_('feedback.nudge.title')}
		</p>
		<p class="mt-1 text-lm-body-sm text-lm-text-muted">{$_('feedback.nudge.body')}</p>
		<div class="mt-3 flex flex-wrap justify-end gap-2 text-lm-label">
			<button
				type="button"
				class="rounded-lm-sm border border-lm-border px-2 py-1 text-lm-text-muted transition-colors hover:bg-lm-surface-muted hover:text-lm-text"
				onclick={() => void store.dismissNudge()}
			>
				{$_('feedback.nudge.never')}
			</button>
			<button
				type="button"
				class="rounded-lm-sm border border-lm-border px-2 py-1 text-lm-text-muted transition-colors hover:bg-lm-surface-muted hover:text-lm-text"
				onclick={() => void store.snoozeNudge()}
			>
				{$_('feedback.nudge.later')}
			</button>
			<button
				type="button"
				class="rounded-lm-sm bg-lm-primary px-2 py-1 text-lm-on-primary transition-all hover:opacity-90 active:scale-95"
				onclick={() => store.acceptNudge()}
			>
				{$_('feedback.nudge.accept')}
			</button>
		</div>
	</div>
{/if}
