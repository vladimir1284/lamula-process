<script lang="ts">
	import type { Snippet } from 'svelte';
	import { windowStore, type CanvasSize } from './windowStore.svelte';
	import {
		MIN_WINDOW_HEIGHT,
		MIN_WINDOW_WIDTH,
		type RadarWindow,
		type WindowRect
	} from './windowTypes';
	import { _ } from '$lib/i18n';
	import { WINDOW_PANELS, isPanelHidden, type MapWindowPayload } from './windowTypes';
	import { pointerDrag } from './actions/pointerDrag';
	import { snapMove, snapResize, type ResizeDir } from './snap';

	interface Props {
		window: RadarWindow;
		bounds: CanvasSize;
		/** Replaces the default `win.title` text in the title bar (e.g. MapWindow's merged
		 * time/radar/product/VCP row) -- falls back to `win.title` when not provided. */
		titleContent?: Snippet;
		children: Snippet;
	}

	let { window: win, bounds, titleContent, children }: Props = $props();

	let panelsOpen = $state(false);
	const panelIds = $derived(WINDOW_PANELS[win.type] ?? []);
	// `legend`/`cuts` are stored in the map payload (they predate this menu); the rest in
	// `win.hiddenPanels`.
	function panelChecked(id: string): boolean {
		const p = win.payload as MapWindowPayload;
		if (id === 'legend') return p.showScale;
		if (id === 'cuts') return p.showCutPanels;
		return !isPanelHidden(win, id);
	}
	function togglePanel(id: string) {
		const p = win.payload as MapWindowPayload;
		if (id === 'legend') p.showScale = !p.showScale;
		else if (id === 'cuts') p.showCutPanels = !p.showCutPanels;
		else windowStore.togglePanel(win.id, id);
	}
	const PANEL_LABEL: Record<string, string> = {
		tools: 'window.panelTools',
		readout: 'window.panelReadout',
		legend: 'window.panelLegend',
		cuts: 'window.panelCuts'
	};

	const focused = $derived(windowStore.focusedId === win.id);

	let dragStartRect: WindowRect = { x: 0, y: 0, width: 0, height: 0 };

	function clamp(v: number, min: number, max: number): number {
		return Math.min(Math.max(v, min), Math.max(min, max));
	}

	function otherRects(): WindowRect[] {
		return windowStore.windows.filter((w) => w.id !== win.id && !w.minimized).map((w) => w.rect);
	}

	function applyGuides(guides: { vertical: number[]; horizontal: number[] }) {
		windowStore.setSnapGuides(guides.vertical.length || guides.horizontal.length ? guides : null);
	}

	const titleBarDrag = {
		onStart: () => {
			windowStore.focus(win.id);
			dragStartRect = { ...win.rect };
		},
		onMove: (dx: number, dy: number) => {
			if (win.maximized) return;
			const minVisible = 48;
			let x = clamp(
				dragStartRect.x + dx,
				-(dragStartRect.width - minVisible),
				bounds.width - minVisible
			);
			let y = clamp(dragStartRect.y + dy, 0, Math.max(0, bounds.height - 32));
			const snapped = snapMove(
				{ x, y, width: dragStartRect.width, height: dragStartRect.height },
				otherRects(),
				bounds
			);
			x += snapped.dx;
			y += snapped.dy;
			applyGuides(snapped.guides);
			windowStore.move(win.id, x, y);
		},
		onEnd: () => windowStore.setSnapGuides(null)
	};

	function resizedRect(start: WindowRect, dir: ResizeDir, dx: number, dy: number): WindowRect {
		let { x, y, width, height } = start;
		if (dir.includes('e')) {
			width = Math.max(MIN_WINDOW_WIDTH, start.width + dx);
		}
		if (dir.includes('w')) {
			width = Math.max(MIN_WINDOW_WIDTH, start.width - dx);
			x = start.x + start.width - width;
		}
		if (dir.includes('s')) {
			height = Math.max(MIN_WINDOW_HEIGHT, start.height + dy);
		}
		if (dir.includes('n')) {
			height = Math.max(MIN_WINDOW_HEIGHT, start.height - dy);
			y = start.y + start.height - height;
		}
		x = Math.max(0, x);
		y = Math.max(0, y);
		width = Math.min(width, Math.max(MIN_WINDOW_WIDTH, bounds.width - x));
		height = Math.min(height, Math.max(MIN_WINDOW_HEIGHT, bounds.height - y));
		return { x, y, width, height };
	}

	function resizeDrag(dir: ResizeDir) {
		return {
			onStart: () => {
				windowStore.focus(win.id);
				dragStartRect = { ...win.rect };
			},
			onMove: (dx: number, dy: number) => {
				if (win.maximized) return;
				const raw = resizedRect(dragStartRect, dir, dx, dy);
				const { rect, guides } = snapResize(raw, dir, otherRects(), bounds);
				applyGuides(guides);
				windowStore.resize(win.id, rect);
			},
			onEnd: () => windowStore.setSnapGuides(null)
		};
	}

	const RESIZE_HANDLES: { dir: ResizeDir; class: string }[] = [
		{ dir: 'n', class: 'top-0 left-2 right-2 h-1.5 cursor-n-resize' },
		{ dir: 's', class: 'bottom-0 left-2 right-2 h-1.5 cursor-s-resize' },
		{ dir: 'e', class: 'top-2 bottom-2 right-0 w-1.5 cursor-e-resize' },
		{ dir: 'w', class: 'top-2 bottom-2 left-0 w-1.5 cursor-w-resize' },
		{ dir: 'ne', class: 'top-0 right-0 h-3 w-3 cursor-ne-resize' },
		{ dir: 'nw', class: 'top-0 left-0 h-3 w-3 cursor-nw-resize' },
		{ dir: 'se', class: 'bottom-0 right-0 h-3 w-3 cursor-se-resize' },
		{ dir: 'sw', class: 'bottom-0 left-0 h-3 w-3 cursor-sw-resize' }
	];
</script>

<svelte:window onclick={() => (panelsOpen = false)} />

{#if !win.minimized}
	<div
		class="glass-panel absolute flex flex-col overflow-hidden rounded-lg border transition-shadow {focused
			? 'border-primary-container! shadow-[0_0_24px_rgba(59,130,246,0.08)]'
			: 'border-outline!'}"
		style="left:{win.rect.x}px; top:{win.rect.y}px; width:{win.rect.width}px; height:{win.rect
			.height}px; z-index:{win.z};"
		role="group"
		aria-label={win.title}
		onpointerdown={() => windowStore.focus(win.id)}
	>
		<!-- Title bar -->
		<div
			class="flex h-8 shrink-0 items-center gap-2 border-b border-outline-variant bg-surface-container-high px-2"
		>
			<div
				use:pointerDrag={titleBarDrag}
				class="flex min-w-0 flex-1 cursor-move items-center gap-2"
			>
				<span class="material-symbols-outlined shrink-0 text-[14px] text-primary-container"
					>drag_indicator</span
				>
				{#if titleContent}
					{@render titleContent()}
				{:else}
					<span class="flex-1 truncate font-mono text-[11px] text-on-surface-variant uppercase">
						{win.title}
					</span>
				{/if}
			</div>
			{#if panelIds.length > 0}
				<div class="relative shrink-0">
					<button
						type="button"
						class="flex h-5 items-center gap-0.5 rounded px-1 font-mono text-[10px] text-on-surface-variant hover:bg-surface-variant/30 hover:text-primary-container"
						title={$_('window.panelsMenu')}
						aria-haspopup="true"
						aria-expanded={panelsOpen}
						onclick={(e) => {
							e.stopPropagation();
							panelsOpen = !panelsOpen;
						}}
					>
						<span class="material-symbols-outlined text-[14px]">view_sidebar</span>
						{$_('window.panelsMenu')}
					</button>
					{#if panelsOpen}
						<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
						<div
							class="absolute top-full right-0 z-50 mt-1 w-40 rounded border border-outline-variant bg-surface-container-high p-2 shadow-lg"
							onclick={(e) => e.stopPropagation()}
						>
							{#each panelIds as id (id)}
								<label
									class="flex items-center gap-2 py-1 font-mono text-[11px] text-on-surface hover:text-primary-container"
								>
									<input
										type="checkbox"
										class="accent-primary-container"
										checked={panelChecked(id)}
										onchange={() => togglePanel(id)}
									/>
									{$_(PANEL_LABEL[id])}
								</label>
							{/each}
						</div>
					{/if}
				</div>
			{/if}
			<button
				type="button"
				class="flex h-5 w-5 shrink-0 items-center justify-center rounded text-on-surface-variant hover:bg-surface-variant/30 hover:text-primary-container"
				title="Minimizar"
				aria-label="Minimizar"
				onclick={() => windowStore.minimize(win.id)}
			>
				<span class="material-symbols-outlined text-[14px]">remove</span>
			</button>
			<button
				type="button"
				class="flex h-5 w-5 shrink-0 items-center justify-center rounded text-on-surface-variant hover:bg-surface-variant/30 hover:text-primary-container"
				title={win.maximized ? 'Restaurar' : 'Maximizar'}
				aria-label={win.maximized ? 'Restaurar' : 'Maximizar'}
				onclick={() => windowStore.toggleMaximize(win.id, bounds)}
			>
				<span class="material-symbols-outlined text-[14px]"
					>{win.maximized ? 'fullscreen_exit' : 'fullscreen'}</span
				>
			</button>
			<button
				type="button"
				class="flex h-5 w-5 shrink-0 items-center justify-center rounded text-on-surface-variant hover:bg-error/30 hover:text-error"
				title="Cerrar"
				aria-label="Cerrar"
				onclick={() => windowStore.close(win.id)}
			>
				<span class="material-symbols-outlined text-[14px]">close</span>
			</button>
		</div>

		<!-- Content -->
		<div class="relative min-h-0 flex-1 overflow-hidden bg-surface-container-lowest">
			{@render children()}
		</div>

		{#if !win.maximized}
			{#each RESIZE_HANDLES as h (h.dir)}
				<div
					use:pointerDrag={resizeDrag(h.dir)}
					class="absolute {h.class}"
					aria-hidden="true"
				></div>
			{/each}
		{/if}
	</div>
{/if}
