<script lang="ts">
	import { _ } from '$lib/i18n';
	import Modal from '$lib/viewer/Modal.svelte';
	import { FEEDBACK_KINDS, FEEDBACK_ROLES, MAX_MESSAGE_LENGTH } from './contract';
	import type { FeedbackKind, FeedbackRole } from './contract';
	import { feedbackStore } from './store.svelte';

	const store = feedbackStore;

	// Seeded from the saved profile so that, from the second message on, the user only writes
	// the message. Seeded once per mount: the dialog owns its fields afterwards.
	let role = $state<FeedbackRole | ''>(store.profile?.role ?? '');
	let roleOther = $state(store.profile?.roleOther ?? '');
	let kind = $state<FeedbackKind>('mejora');
	let rating = $state<number | null>(null);
	let message = $state('');
	let displayName = $state(store.profile?.displayName ?? '');
	let email = $state(store.profile?.email ?? '');
	let organization = $state(store.profile?.organization ?? '');
	let country = $state(store.profile?.country ?? '');
	let contactOpen = $state(false);

	const charsLeft = $derived(MAX_MESSAGE_LENGTH - message.length);
	const sending = $derived(store.sendState === 'sending');

	function onSubmit(event: SubmitEvent) {
		event.preventDefault();
		if (role === '') {
			store.formErrors = ['feedback.errors.roleRequired'];
			return;
		}
		void store.submit({
			role,
			roleOther: roleOther || undefined,
			kind,
			rating,
			message,
			profile: {
				displayName: displayName || null,
				email: email || null,
				organization: organization || null,
				country: country || null
			}
		});
	}

	function selectTab(tab: 'send' | 'mine') {
		store.dialogTab = tab;
		if (tab === 'mine') {
			void store.refreshThread();
			void store.markThreadRead();
		}
	}

	function formatDate(iso: string): string {
		const parsed = new Date(iso);
		return Number.isNaN(parsed.getTime())
			? iso
			: parsed.toISOString().replace('T', ' ').slice(0, 16);
	}
</script>

<Modal
	open={store.dialogOpen}
	title={$_('feedback.dialog.title')}
	icon="feedback"
	maxWidthClass="max-w-xl"
	onclose={() => store.closeDialog()}
>
	<div class="flex flex-col gap-3 text-lm-label">
		<div class="flex gap-1 border-b border-lm-border">
			{#each [['send', 'feedback.dialog.tabSend'], ['mine', 'feedback.dialog.tabMine']] as const as [tab, key] (tab)}
				<button
					type="button"
					class="rounded-t px-3 py-1 text-lm-caption transition-colors {store.dialogTab === tab
						? 'bg-lm-accent-soft text-lm-accent'
						: 'text-lm-text-muted hover:text-lm-text'}"
					onclick={() => selectTab(tab)}
				>
					{$_(key)}
					{#if tab === 'mine' && store.unreadReplies > 0}
						<span class="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-lm-alert-dot align-middle"
						></span>
					{/if}
				</button>
			{/each}
		</div>

		{#if store.dialogTab === 'send'}
			{#if store.sendState === 'sent' || store.sendState === 'queued'}
				<p class="flex items-center gap-2 text-lm-body-sm text-lm-text">
					<span class="material-symbols-outlined text-[18px]">
						{store.sendState === 'sent' ? 'check_circle' : 'schedule_send'}
					</span>
					{store.sendState === 'sent' ? $_('feedback.dialog.sent') : $_('feedback.dialog.queued')}
				</p>
				{#if store.queueDropped}
					<p class="text-lm-caption text-lm-late">{$_('feedback.queue.dropped')}</p>
				{/if}
				<div class="flex justify-end border-t border-lm-border pt-3">
					<button
						type="button"
						class="rounded-lm-sm border border-lm-border bg-lm-surface-muted px-3 py-1 text-lm-text transition-colors hover:bg-lm-surface-muted"
						onclick={() => store.closeDialog()}
					>
						{$_('feedback.dialog.close')}
					</button>
				</div>
			{:else}
				<p class="text-lm-body-sm text-lm-text-muted">{$_('feedback.dialog.intro')}</p>

				<form class="flex flex-col gap-3" onsubmit={onSubmit}>
					<div class="flex flex-wrap gap-3">
						<label class="flex flex-col gap-1">
							<span class="text-lm-caption text-lm-text-muted">{$_('feedback.form.role')}</span>
							<select
								bind:value={role}
								class="w-48 rounded-lm-sm border border-lm-border bg-lm-surface-muted px-2 py-1 text-lm-text"
							>
								<option value="">{$_('feedback.form.rolePlaceholder')}</option>
								{#each FEEDBACK_ROLES as value (value)}
									<option {value}>{$_(`feedback.roles.${value}`)}</option>
								{/each}
							</select>
						</label>

						{#if role === 'otro'}
							<label class="flex flex-col gap-1">
								<span class="text-lm-caption text-lm-text-muted"
									>{$_('feedback.form.roleOther')}</span
								>
								<input
									bind:value={roleOther}
									class="w-48 rounded-lm-sm border border-lm-border bg-lm-surface-muted px-2 py-1 text-lm-text"
								/>
							</label>
						{/if}

						<label class="flex flex-col gap-1">
							<span class="text-lm-caption text-lm-text-muted">{$_('feedback.form.kind')}</span>
							<select
								bind:value={kind}
								class="w-40 rounded-lm-sm border border-lm-border bg-lm-surface-muted px-2 py-1 text-lm-text"
							>
								{#each FEEDBACK_KINDS as value (value)}
									<option {value}>{$_(`feedback.kinds.${value}`)}</option>
								{/each}
							</select>
						</label>

						<label class="flex flex-col gap-1">
							<span class="text-lm-caption text-lm-text-muted">{$_('feedback.form.rating')}</span>
							<select
								bind:value={rating}
								class="w-32 rounded-lm-sm border border-lm-border bg-lm-surface-muted px-2 py-1 text-lm-text"
							>
								<option value={null}>{$_('feedback.form.ratingNone')}</option>
								{#each [1, 2, 3, 4, 5] as value (value)}
									<option {value}>{value}</option>
								{/each}
							</select>
						</label>
					</div>

					<label class="flex flex-col gap-1">
						<span class="text-lm-caption text-lm-text-muted">{$_('feedback.form.message')}</span>
						<textarea
							bind:value={message}
							rows="5"
							maxlength={MAX_MESSAGE_LENGTH}
							placeholder={$_('feedback.form.messagePlaceholder')}
							class="w-full rounded-lm-sm border border-lm-border bg-lm-surface-muted px-2 py-1 text-lm-text"
						></textarea>
						<span class="self-end text-lm-caption text-lm-text-muted">
							{$_('feedback.form.charsLeft', { values: { count: charsLeft } })}
						</span>
					</label>

					<details bind:open={contactOpen}>
						<summary class="cursor-pointer text-lm-caption text-lm-text-muted"
							>{$_('feedback.dialog.contact')}</summary
						>
						<div class="mt-2 flex flex-wrap gap-3">
							<label class="flex flex-col gap-1">
								<span class="text-lm-caption text-lm-text-muted"
									>{$_('feedback.form.displayName')}</span
								>
								<input
									bind:value={displayName}
									class="w-40 rounded-lm-sm border border-lm-border bg-lm-surface-muted px-2 py-1 text-lm-text"
								/>
							</label>
							<label class="flex flex-col gap-1">
								<span class="text-lm-caption text-lm-text-muted">{$_('feedback.form.email')}</span>
								<input
									bind:value={email}
									type="email"
									class="w-52 rounded-lm-sm border border-lm-border bg-lm-surface-muted px-2 py-1 text-lm-text"
								/>
							</label>
							<label class="flex flex-col gap-1">
								<span class="text-lm-caption text-lm-text-muted"
									>{$_('feedback.form.organization')}</span
								>
								<input
									bind:value={organization}
									class="w-40 rounded-lm-sm border border-lm-border bg-lm-surface-muted px-2 py-1 text-lm-text"
								/>
							</label>
							<label class="flex flex-col gap-1">
								<span class="text-lm-caption text-lm-text-muted">{$_('feedback.form.country')}</span
								>
								<input
									bind:value={country}
									class="w-32 rounded-lm-sm border border-lm-border bg-lm-surface-muted px-2 py-1 text-lm-text"
								/>
							</label>
						</div>
					</details>

					{#if store.formErrors.length > 0}
						<ul class="flex flex-col gap-1 text-lm-caption text-lm-late">
							{#each store.formErrors as key (key)}
								<li>{$_(key)}</li>
							{/each}
						</ul>
					{/if}

					{#if store.serverMessage}
						<p class="text-lm-caption text-lm-late">
							{$_('feedback.errors.rejected', { values: { detail: store.serverMessage } })}
						</p>
					{/if}

					{#if store.pending > 0}
						<p class="text-lm-caption text-lm-text-muted">
							{$_('feedback.queue.pending', { values: { count: store.pending } })}
						</p>
					{/if}

					<p class="text-lm-caption text-lm-text-muted">{$_('feedback.dialog.privacy')}</p>

					<div class="flex justify-end gap-2 border-t border-lm-border pt-3">
						<button
							type="button"
							class="rounded-lm-sm border border-lm-border bg-lm-surface-muted px-3 py-1 text-lm-text transition-colors hover:bg-lm-surface-muted"
							onclick={() => store.closeDialog()}
						>
							{$_('feedback.dialog.close')}
						</button>
						<button
							type="submit"
							disabled={sending}
							class="flex items-center gap-1 rounded-lm-sm bg-lm-primary px-3 py-1 text-lm-on-primary transition-all hover:opacity-90 active:scale-95 disabled:opacity-50"
						>
							<span class="material-symbols-outlined text-[16px]">send</span>
							{sending ? $_('feedback.dialog.sending') : $_('feedback.dialog.submit')}
						</button>
					</div>
				</form>
			{/if}
		{:else}
			{#if store.threadLoading}
				<p class="text-lm-body-sm text-lm-text-muted">{$_('feedback.thread.loading')}</p>
			{:else if store.threadFailed}
				<p class="text-lm-body-sm text-lm-late">{$_('feedback.thread.error')}</p>
			{:else if store.thread.length === 0}
				<p class="text-lm-body-sm text-lm-text-muted">{$_('feedback.thread.empty')}</p>
			{:else}
				<ul class="flex flex-col gap-3">
					{#each store.thread as item (item.id)}
						<li class="rounded-lm-sm border border-lm-border bg-lm-surface-muted p-3">
							<div class="flex items-center justify-between gap-2 text-lm-caption">
								<span class="text-lm-text">{$_(`feedback.kinds.${item.kind}`)}</span>
								<span class="text-lm-text-muted">{$_(`feedback.thread.status.${item.status}`)}</span
								>
							</div>
							<p class="mt-1 text-lm-body-sm whitespace-pre-wrap text-lm-text">{item.message}</p>
							<p class="mt-1 text-lm-caption text-lm-text-muted">
								{$_('feedback.thread.sentAt', { values: { value: formatDate(item.createdAt) } })}
							</p>

							{#if item.replies.length > 0}
								<div class="mt-2 border-t border-lm-border pt-2">
									<p class="text-lm-caption text-lm-text-muted">
										{$_('feedback.thread.replies')}
									</p>
									{#each item.replies as reply (reply.id)}
										<p class="mt-1 text-lm-body-sm whitespace-pre-wrap text-lm-text">
											{reply.body}
										</p>
									{/each}
								</div>
							{:else}
								<p class="mt-2 text-lm-caption text-lm-text-muted">
									{$_('feedback.thread.noReplies')}
								</p>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		{/if}
	</div>
</Modal>
