<!--
	Appointments on a time axis: one column per person or day with time running down, or one row each with time running
	right (`view.axis`). The day fills the window and stretches with the zoom; zoomed in, the grid scrolls inside the
	window's height so the heads stay in view. The behaviour lives in `TimeGridModel`, the columns in `GridTrack`.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import ResizeHandle from '@clinks/ui/kit/ResizeHandle.svelte';
	import AppointmentPeek from './AppointmentPeek.svelte';
	import WeekScroll from './WeekScroll.svelte';
	import GridColumnLabel from './GridColumnLabel.svelte';
	import GridTrack from './GridTrack.svelte';
	import type { GridColumn, GridHandlers, GridView } from '#lib/features/calendar/grid-types';
	import { TimeGridModel, type GridSelection } from '#lib/features/calendar/time-grid.svelte';
	import { maxZoom } from '#lib/features/calendar/zoom.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		columns,
		handlers,
		selection,
		view = {},
	}: {
		columns: GridColumn[];
		handlers: GridHandlers;
		/** The marked, dragged and pointed-at appointment, shared with the page (a list beside the grid drags onto it). */
		selection: GridSelection;
		view?: GridView;
	} = $props();
	const workspace = useWorkspace();
	const grid = new TimeGridModel(() => ({ columns, handlers, selection, view }), workspace.platform.preferences);
	const scale = grid.scale;
	const gridId = $props.id();
	let frame = $state<HTMLDivElement>();
	// Start on the working day while leaving the early hours reachable.
	$effect(() => {
		if (frame && view.fullDay && scale.horizontal) frame.scrollLeft = untrack(() => scale.offset(6 * 60));
	});
	const week = $derived(!scale.horizontal && columns.length > 1 && columns.every((column) => column.day));
	/** Height of the horizontal layout's rows, for the label column's resize handle. */
	let rowsHeight = $state(0);
	// Fit a whole number of days beside the fixed clock, so the last visible appointment is readable.
	const layout = $derived(scale.weekColumns(week ? columns.length : 1));
	const nowInView = $derived(scale.nowShown && columns.some((column) => column.highlight || column.now));
	const landingTint = {
		destructive: 'tint-destructive',
		warning: 'tint-warning',
		success: 'tint-success',
		primary: 'tint-primary',
	};
	const zoomButton =
		'text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring grid size-8 place-items-center rounded-md border pointer-coarse:size-11 outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-40';

	/** Brings a time into view, e.g. the visit a panel beside the plan is about. */
	export function reveal(minutes: number) {
		if (!frame || !scale.horizontal) return;
		const at = scale.offset(minutes);
		const visible = frame.clientWidth - scale.labelWidth;
		if (at >= frame.scrollLeft && at + 120 <= frame.scrollLeft + visible) return;
		frame.scrollTo({ left: Math.max(0, at - visible / 3), behavior: prefersReducedMotion.current ? 'auto' : 'smooth' });
	}

	/** Zooms around the middle of the visible grid; the page's own controls (density, «⋯») call this. */
	export function stepZoom(direction: 1 | -1 | 0) {
		scale.stepZoom(direction);
	}
</script>

<svelte:window
	ondragend={() => grid.dragEnd()}
	onpointermove={(event) => grid.resize.move(event)}
	onpointerup={(event) => grid.resize.finish(event)}
	onpointercancel={(event) => grid.resize.cancel(event)}
	onblur={() => grid.resize.cancel()}
	onkeydown={(event) => event.key === 'Escape' && grid.resize.cancel()}
/>

{#if !view.zoom}<div class="mb-1 flex items-center justify-end gap-1">
		<button
			type="button"
			class={zoomButton}
			aria-label={workspace.t('ui.ws.calendar.zoom_out')}
			title={workspace.t('ui.ws.calendar.zoom_out')}
			disabled={!scale.zoomed}
			onclick={() => stepZoom(-1)}
		>
			<Minus class="size-4" aria-hidden="true" />
		</button>
		<button
			type="button"
			class={zoomButton}
			aria-label={workspace.t('ui.ws.calendar.zoom_in')}
			title={workspace.t('ui.ws.calendar.zoom_in')}
			disabled={scale.zoom.of(scale.axis) >= maxZoom}
			onclick={() => stepZoom(1)}
		>
			<Plus class="size-4" aria-hidden="true" />
		</button>
	</div>{/if}

{#if week && frame && layout.visibleDays < columns.length}
	<WeekScroll {frame} days={columns.length} visibleDays={layout.visibleDays} />
{/if}

<!-- svelte-ignore a11y_no_noninteractive_tabindex (a scrolling region must be reachable by keyboard) -->
<div
	bind:this={frame}
	id={gridId}
	role={week ? 'region' : undefined}
	aria-label={week ? workspace.t('ui.ws.calendar.days_region') : undefined}
	tabindex={week ? 0 : undefined}
	{@attach (frame) => scale.observe(frame)}
	{@attach (frame) => scale.gestures(frame)}
	{@attach (frame) => grid.press.watch(frame)}
	{@attach (frame) => grid.watchDragScroll(frame)}
	data-reserve="64"
	data-zoom={scale.zoom.of(scale.axis)}
	class:snap-x={week}
	class:snap-mandatory={week}
	class:overscroll-x-contain={week}
	style:scroll-padding-left={week ? layout.clock + 'px' : undefined}
	class="mobile-panel rounded-xl border {scale.zoomed && !scale.horizontal
		? 'overflow-auto overscroll-contain'
		: 'overflow-x-auto'}"
	style:max-height={scale.zoomed && !scale.horizontal ? `${Math.max(320, scale.available)}px` : undefined}
	style:touch-action="pan-x pan-y"
>
	{#if scale.horizontal}
		<div
			id="{gridId}-rows"
			class="grid w-max min-w-full"
			style:grid-template-columns="{scale.labelWidth}px {scale.length}px"
			bind:clientHeight={rowsHeight}
		>
			<div class="bg-background sticky left-0 z-[11] flex items-center border-r px-3">
				{@render view.corner?.(scale.labelWidth)}
				{#if view.labelResize}
					<!-- Down the whole label column, kept beside it while the plan scrolls sideways. -->
					<ResizeHandle
						panel={{ label: view.labelResize.label, controls: `${gridId}-rows` }}
						range={{ value: scale.labelWidth, min: view.labelResize.min, max: view.labelResize.max }}
						events={{ onresize: view.labelResize.onresize, oncommit: view.labelResize.oncommit }}
						layout={{ class: 'print:hidden', style: `height: ${rowsHeight}px` }}
					/>
				{/if}
			</div>
			<div data-grid-head class="relative {view.corner ? 'h-9' : 'h-7'}">
				{#if nowInView}
					<span
						class="bg-primary pointer-events-none absolute bottom-0 size-2 -translate-x-1/2 translate-y-1/2 rounded-full"
						style:left="{scale.offset(scale.nowMinutes)}px"
						aria-hidden="true"
					></span>
				{/if}
				{#each scale.hours as hour (hour)}
					<span
						class="text-muted-foreground absolute -translate-x-1/2 text-[11px] tabular-nums {view.corner
							? 'top-2.5'
							: 'top-1.5'}"
						style:left="{scale.offset(hour * 60)}px"
					>
						{hour > scale.start / 60 ? `${hour}:00` : ''}
					</span>
				{/each}
			</div>
			{#each columns as column (column.key)}
				<div
					class="group/head sticky left-0 z-10 flex flex-col justify-center border-t border-r px-3 text-sm transition-colors {grid.landing ===
						column.key && grid.suggested
						? landingTint[grid.tone]
						: 'bg-background'} {column.highlight ? 'text-primary font-semibold' : ''}"
				>
					<GridColumnLabel {column} {view} labelWidth={scale.labelWidth} />
				</div>
				<GridTrack {grid} {column} />
			{/each}
		</div>
	{:else}
		<div
			class="grid min-w-0"
			style:grid-template-columns="{layout.clock}px repeat({columns.length}, minmax(7rem, 1fr))"
			style:width={layout.width ? layout.width + 'px' : undefined}
		>
			<div class="bg-background sticky top-0 z-[12] flex items-stretch border-b {week ? 'left-0 border-r' : ''}">
				{@render view.corner?.(layout.clock)}
			</div>
			{#each columns as column (column.key)}
				<div
					data-grid-head
					class:snap-start={week}
					class="group/head bg-background sticky top-0 z-10 border-b border-l px-2 py-2 text-center text-sm {column.highlight &&
					!column.day
						? 'text-primary font-semibold'
						: ''}"
				>
					<GridColumnLabel {column} {view} labelWidth={scale.labelWidth} />
				</div>
			{/each}
			<div class={week ? 'bg-background sticky left-0 z-[11] border-r' : 'relative'} style:height="{scale.length}px">
				{#each scale.hours as hour (hour)}
					<span
						class="text-muted-foreground absolute right-2 -translate-y-1/2 text-[11px] tabular-nums"
						style:top="{scale.offset(hour * 60)}px"
					>
						{hour > scale.start / 60 ? `${String(hour).padStart(2, '0')}:00` : ''}
					</span>
				{/each}
			</div>
			{#each columns as column (column.key)}
				<GridTrack {grid} {column} />
			{/each}
		</div>
	{/if}
</div>

<Sheet.Root
	open={grid.touchPeek !== null}
	onOpenChange={(open) => {
		if (!open) grid.touchPeek = null;
	}}
>
	<Sheet.Content
		side="bottom"
		class="max-h-[85dvh] overflow-y-auto px-4 pt-6 pb-[calc(1rem+env(safe-area-inset-bottom))]"
		aria-labelledby="{gridId}-peek-title"
	>
		{#if grid.touchPeek}
			<div class="text-sm">
				<AppointmentPeek appointment={grid.touchPeek} {handlers} titleId="{gridId}-peek-title" />
			</div>
			<Button class="mt-4 min-h-11 w-full" onclick={() => grid.openPeeked()}>
				{workspace.t('ui.ws.calendar.peek.open')}
			</Button>
		{/if}
	</Sheet.Content>
</Sheet.Root>
