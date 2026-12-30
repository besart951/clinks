<script lang="ts">
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import Grip from '@lucide/svelte/icons/grip-vertical';
	import Dock from '@lucide/svelte/icons/panel-right';
	import Float from '@lucide/svelte/icons/panels-top-left';
	import type { Task } from '@clinks/domain/tasks';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { onDestroy } from 'svelte';
	import { innerWidth } from 'svelte/reactivity/window';
	import { MediaQuery } from 'svelte/reactivity';
	import ResizeHandle from '@clinks/ui/kit/ResizeHandle.svelte';
	import TaskDetail from './TaskDetail.svelte';

	/**
	 * A task beside the board. From tablet width the window does not block the page: the board stays usable and
	 * another task opens in the same window. Docked, it takes a width the user drags, and tells the page how much
	 * room to leave (`onreserve`) so nothing lies under it. On a phone it fills the screen and is modal.
	 */
	let { id, onClose, onreserve }: { id: Task['id']; onClose: () => void; onreserve?: (width: number) => void } =
		$props();
	const workspace = useWorkspace();
	const preferenceKey = 'planner.taskWindow.' + workspace.session.user?.id;
	type Position = { x: number; y: number };
	type Layout = { docked: boolean; position: Position | null; width: number };
	const minWidth = 360;
	const defaultWidth = 736;
	const wide = new MediaQuery('(min-width: 48rem)');
	const panelId = $props.id();
	/** The board keeps at least this much beside a docked window. */
	const maxWidth = $derived(Math.max(minWidth, (innerWidth.current ?? minWidth) - 640));
	const saved = workspace.platform.preferences.read<Layout | null>(preferenceKey, null);
	let layout = $state<Layout>({
		docked: saved?.docked === true,
		position:
			saved?.position && Number.isFinite(saved.position.x) && Number.isFinite(saved.position.y) ? saved.position : null,
		width: Number.isFinite(saved?.width) ? Math.max(minWidth, saved!.width) : defaultWidth,
	});
	const dockedWidth = $derived(Math.min(layout.width, maxWidth));

	function reserve() {
		onreserve?.(layout.docked && wide.current ? dockedWidth : 0);
	}

	// The dialog primitive always announces a modal; from tablet width this window is not one.
	$effect(() => {
		panel?.setAttribute('aria-modal', wide.current ? 'false' : 'true');
	});

	$effect(reserve);
	onDestroy(() => onreserve?.(0));
	let panel = $state<HTMLElement | null>(null);
	let detail = $state<TaskDetail>();
	let drag: { id: number; offset: Position } | null = null;
	const opener = typeof document !== 'undefined' ? document.activeElement : null;

	function save() {
		workspace.platform.preferences.write(preferenceKey, $state.snapshot(layout));
	}

	function toggleDock() {
		layout.docked = !layout.docked;
		save();
	}

	function resize(width: number) {
		layout.width = width;
	}

	/** Shows another task in this window; asks first when the open one has unsaved changes. */
	export function leave(then: () => void) {
		if (detail) detail.leave(then);
		else then();
	}

	function move(x: number, y: number) {
		if (!panel) return;
		layout.position = {
			x: Math.max(0, Math.min(x, window.innerWidth - panel.offsetWidth)),
			y: Math.max(0, Math.min(y, window.innerHeight - panel.offsetHeight)),
		};
	}

	function start(event: PointerEvent) {
		if (!event.isPrimary || event.button !== 0 || !panel) return;
		// Without this the browser may start its own drag (of a selection or a draggable row behind the
		// window) and cancel the pointer mid-move.
		event.preventDefault();
		const grip = event.currentTarget as HTMLElement;
		grip.focus({ preventScroll: true });
		const rect = panel.getBoundingClientRect();
		drag = { id: event.pointerId, offset: { x: event.clientX - rect.left, y: event.clientY - rect.top } };
		grip.setPointerCapture(event.pointerId);
	}

	function moving(event: PointerEvent) {
		if (!drag || event.pointerId !== drag.id) return;
		move(event.clientX - drag.offset.x, event.clientY - drag.offset.y);
	}

	function end(event: PointerEvent) {
		if (!drag || event.pointerId !== drag.id) return;
		drag = null;
		if (event.type === 'pointerup' && event.clientX >= window.innerWidth - 24) layout.docked = true;
		save();
	}

	function keyboard(event: KeyboardEvent) {
		const steps: Record<string, Position> = {
			ArrowLeft: { x: -1, y: 0 },
			ArrowRight: { x: 1, y: 0 },
			ArrowUp: { x: 0, y: -1 },
			ArrowDown: { x: 0, y: 1 },
		};
		const step = steps[event.key];
		if (!panel || !step) return;
		event.preventDefault();
		const rect = panel.getBoundingClientRect();
		move(rect.left + step.x * 16, rect.top + step.y * 16);
		save();
	}

	function requestClose() {
		if (detail) detail.requestClose();
		else onClose();
	}
</script>

<Dialog.Root
	bind:open={
		() => true,
		(next) => {
			if (!next) requestClose();
		}
	}
>
	<Dialog.Content
		bind:ref={panel}
		id={panelId}
		data-task-window={layout.docked ? 'docked' : 'floating'}
		style="--task-dock:{dockedWidth}px;{layout.position
			? `--task-left:${layout.position.x}px;--task-top:${layout.position.y}px`
			: ''}"
		aria-describedby={undefined}
		overlay={!wide.current}
		trapFocus={!wide.current}
		preventScroll={!wide.current}
		interactOutsideBehavior={wide.current ? 'ignore' : 'close'}
		onCloseAutoFocus={(event) => {
			if (opener instanceof HTMLElement && opener.isConnected) {
				event.preventDefault();
				opener.focus({ preventScroll: true });
			}
		}}
		closeLabel={workspace.t('ui.ws.close')}
	>
		{#if layout.docked && wide.current}
			<ResizeHandle
				panel={{ label: workspace.t('ui.ws.planner.window_resize'), controls: panelId }}
				range={{ value: dockedWidth, min: minWidth, max: maxWidth }}
				layout={{ reversed: true, class: 'right-auto left-0 -translate-x-1/2' }}
				events={{ onresize: resize, oncommit: save }}
			/>
		{/if}
		<div class="flex min-w-0 items-center gap-2 border-b py-2 pr-12 pl-3">
			{#if !layout.docked}
				<button
					type="button"
					class="hidden touch-none cursor-grab items-center rounded p-2 select-none focus-visible:outline active:cursor-grabbing md:flex"
					aria-label={workspace.t('ui.ws.planner.window_move')}
					title={workspace.t('ui.ws.planner.window_move')}
					onpointerdown={start}
					onpointermove={moving}
					onpointerup={end}
					onpointercancel={end}
					onlostpointercapture={end}
					onkeydown={keyboard}
				>
					<Grip class="size-4" />
				</button>
			{/if}
			<Dialog.Title class="min-w-0 flex-1 text-sm">{workspace.t('ui.ws.planner.details')}</Dialog.Title>
			<Button variant="outline" size="sm" class="hidden md:inline-flex" onclick={toggleDock}>
				{#if layout.docked}<Float />{workspace.t('ui.ws.planner.window_float')}{:else}<Dock />{workspace.t(
						'ui.ws.planner.window_dock',
					)}{/if}
			</Button>
		</div>
		<div class="min-h-0 overflow-auto overscroll-contain px-4 py-3">
			{#key id}<TaskDetail bind:this={detail} {id} {onClose} />{/key}
		</div>
	</Dialog.Content>
</Dialog.Root>

<style>
	:global([data-task-window]) {
		translate: none;
		transition-property: none;
		inset: 0;
		width: 100%;
		height: 100dvh;
		max-width: none;
		max-height: none;
		padding: 0;
		gap: 0;
		overflow: visible;
		grid-template-rows: auto minmax(0, 1fr);
		border-radius: 0;
	}
	@media (min-width: 48rem) {
		:global([data-task-window='floating']) {
			--task-width: min(76vw, 64rem);
			--task-height: min(80dvh, 56rem);
			inset: auto;
			width: var(--task-width);
			height: var(--task-height);
			left: clamp(0px, var(--task-left, calc((100% - var(--task-width)) / 2)), calc(100% - var(--task-width)));
			top: clamp(0px, var(--task-top, calc((100dvh - var(--task-height)) / 2)), calc(100dvh - var(--task-height)));
			border-radius: var(--radius-xl);
			z-index: 40;
			box-shadow: var(--shadow-xl);
		}
		:global([data-task-window='docked']) {
			left: auto;
			width: var(--task-dock);
			/* Below the app's modal dialogs, which may open from the window. */
			z-index: 40;
			box-shadow: var(--shadow-lg);
		}
	}
</style>
