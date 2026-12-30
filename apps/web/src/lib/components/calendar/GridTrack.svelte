<!--
	One column (vertical) or row (horizontal) of a time grid: hour lines, the practice's open and closed bands, the
	current time, a client's arrival window while a visit is dragged or pointed at, where a drop would land, and the
	appointments in side-by-side lanes. A double click on free time creates an appointment there.
-->
<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import X from '@lucide/svelte/icons/x';
	import { layoutDay } from '@clinks/domain/layout';
	import { weekGroups } from '#lib/features/calendar/week-groups';
	import WeekGroup from './WeekGroup.svelte';
	import GridBlock from './GridBlock.svelte';
	import { minutesToTime } from '@clinks/domain/dates';
	import type { GridColumn } from '#lib/features/calendar/grid-types';
	import type { TimeGridModel } from '#lib/features/calendar/time-grid.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { grid, column }: { grid: TimeGridModel; column: GridColumn } = $props();
	const workspace = useWorkspace();
	const scale = $derived(grid.scale);
	const horizontal = $derived(scale.horizontal);
	let width = $state(0);
	const slots = $derived(layoutDay(column.appointments, scale.start, scale.end));
	const groups = $derived(weekGroups(slots, column.day && !horizontal && scale.width < 640 ? width : 0));
	let focused = $state<string>();
	const activeId = $derived(
		groups.some((group) => group.items.some((item) => item.appointment.id === focused))
			? focused
			: groups[0]?.items[0]?.appointment.id,
	);

	// Each time track has a single tab stop. Leave Alt + arrows to the resize handles.
	function navigate(event: KeyboardEvent & { currentTarget: HTMLDivElement }) {
		if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
		if (!(event.target instanceof HTMLButtonElement) || !event.target.dataset.entryId) return;
		const entries = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-entry-id]'));
		const index = entries.indexOf(event.target);
		if (index < 0) return;
		let next = index;
		switch (event.key) {
			case scale.earlierKey:
				next--;
				break;
			case scale.laterKey:
				next++;
				break;
			case 'Home':
				next = 0;
				break;
			case 'End':
				next = entries.length - 1;
				break;
			default:
				return;
		}
		event.preventDefault();
		entries[next]?.focus();
	}
	const arrival = $derived(grid.arrival?.date === column.date ? grid.arrival : null);
	const arrivalBand = $derived(arrival && scale.span(arrival.from, arrival.to));
	const dragging = $derived(grid.suggested?.appointment ?? grid.selection.dragging);
	const landingAt = $derived(grid.suggested?.minutes ?? grid.hover?.minutes ?? 0);
	const preview = $derived(
		grid.landing === column.key && dragging
			? {
					minutes: landingAt,
					box: scale.place(
						landingAt - scale.start,
						(new Date(dragging.end).getTime() - new Date(dragging.start).getTime()) / 60000,
					),
				}
			: null,
	);
	const tints = {
		destructive: { border: 'border-destructive', fill: 'tint-destructive', text: 'text-destructive' },
		warning: { border: 'border-warning', fill: 'tint-warning', text: 'text-warning' },
		success: { border: 'border-success', fill: 'tint-success', text: 'text-success' },
		primary: { border: 'border-primary', fill: 'bg-primary/10', text: 'text-primary' },
	};
	const marks = { destructive: X, warning: TriangleAlert, success: Check, primary: Check };
	/** Puts a placement on the time axis only; across it the element fills the track. */
	function along(box: { top: string; left: string; width: string; height: string }) {
		return horizontal ? { left: box.left, width: box.width } : { top: box.top, height: box.height };
	}
</script>

<div
	data-grid-column={column.key}
	bind:clientWidth={width}
	class="relative {horizontal ? 'border-t' : 'border-l'} {grid.editable ? 'cursor-copy' : ''}"
	style:height={horizontal ? `${column.size ?? 64}px` : `${scale.length}px`}
	style:width={horizontal ? `${scale.length}px` : undefined}
	style:background-image="repeating-linear-gradient(to {horizontal ? 'right' : 'bottom'}, var(--border) 0, var(--border)
	1px, transparent 1px, transparent {60 * scale.pixelsPerMinute}px)"
	role="grid"
	tabindex="-1"
	aria-label={workspace.t('ui.ws.calendar.column', { label: `${column.label} ${column.sublabel ?? ''}`.trim() })}
	onclick={(event) => grid.slotClick(event, column)}
	onfocusin={(event) => {
		if (event.target instanceof HTMLButtonElement && event.target.dataset.entryId)
			focused = event.target.dataset.entryId;
	}}
	onkeydown={navigate}
	ondragover={(event) => grid.dragOver(event, column)}
	ondragleave={(e) => {
		if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) grid.hover = null;
	}}
	ondrop={(event) => grid.drop(event, column)}
>
	{#each column.bands ?? [] as band ([band.from, band.to, band.closed, band.label].join('/'))}
		{@const box = scale.span(band.from, band.to)}
		{#if box}
			{@const at = along(box)}
			<div
				class="pointer-events-none absolute overflow-hidden text-[10px] {band.closed
					? 'bg-muted/85 text-muted-foreground'
					: 'bg-emerald-500/5'} {horizontal ? 'inset-y-0' : 'inset-x-0'}"
				style:top={at.top}
				style:left={at.left}
				style:width={at.width}
				style:height={at.height}
				title={band.label}
			>
				{#if band.closed}{band.label}{:else}<span class="sr-only">{band.label}</span>{/if}
			</div>
		{/if}
	{/each}
	{#if (column.highlight || column.now) && scale.nowShown}
		<div
			class="bg-primary pointer-events-none absolute z-[5] {horizontal ? 'inset-y-0 w-px' : 'inset-x-0 h-px'}"
			style:top={horizontal ? undefined : `${scale.offset(scale.nowMinutes)}px`}
			style:left={horizontal ? `${scale.offset(scale.nowMinutes)}px` : undefined}
		></div>
	{/if}
	{#if arrival && arrivalBand}
		{@const at = along(arrivalBand)}
		<!-- Show the client's arrival window alongside the proposed start. -->
		<div
			data-arrival-window
			class="arrival-window pointer-events-none absolute z-[2] border-emerald-500/70 {horizontal
				? 'inset-y-0 border-x border-dashed'
				: 'inset-x-0 border-y border-dashed'}"
			style:top={at.top}
			style:height={at.height}
			style:left={at.left}
			style:width={at.width}
		></div>
		{#if grid.labelled === column.key}
			<!-- Above the appointments, so it stays readable where they overlap the window. -->
			<span
				data-arrival-label
				class="pointer-events-none absolute z-[8] rounded border border-emerald-600 bg-white px-1 text-[10px] font-semibold whitespace-nowrap text-emerald-800 shadow-xs dark:bg-zinc-900 dark:text-emerald-300"
				style:top={horizontal ? '2px' : `calc(${arrivalBand.top} + 2px)`}
				style:left={horizontal ? `calc(${arrivalBand.left} + 2px)` : '2px'}
			>
				{workspace.t('ui.ws.spitex.window', { window: arrival.window })}
			</span>
		{/if}
	{/if}
	{#if preview}
		{@const tint = tints[grid.tone]}
		{#if grid.suggested}
			<!--
				While dragging, the label stays by the pointer: the sticky row headings cover the beginning of the track. A
				place proposed from a panel has no pointer here, so its label sits on the place itself.
			-->
			{@const Mark = marks[grid.tone]}
			<div
				data-tour-preview
				class="bg-popover text-popover-foreground pointer-events-none z-30 rounded-lg border-2 px-2.5 py-1.5 text-xs shadow-lg {tint.border} {grid
					.selection.dragging
					? 'fixed w-80 max-w-[calc(100vw-1rem)]'
					: 'absolute w-max max-w-72'}"
				style:left={grid.selection.dragging
					? `clamp(0.5rem, calc(${grid.pointer.clientX}px - 10rem), calc(100vw - 20.5rem))`
					: horizontal
						? `min(${preview.box.left}, calc(100% - 18rem))`
						: '2px'}
				style:bottom={!grid.selection.dragging
					? horizontal
						? 'calc(100% + 2px)'
						: `calc(100% - ${preview.box.top} + 2px)`
					: grid.pointer.clientY > 144
						? 'calc(100% - ' + grid.pointer.clientY + 'px + 1.75rem)'
						: undefined}
				style:top={grid.selection.dragging && grid.pointer.clientY <= 144
					? grid.pointer.clientY + 28 + 'px'
					: undefined}
			>
				<p class="flex items-center gap-1.5 text-sm font-semibold tabular-nums">
					<Mark class="size-4 shrink-0 {tint.text}" aria-hidden="true" />{grid.suggested.timing}
				</p>
				<p class="text-muted-foreground truncate">{grid.suggested.label} · {column.label}</p>
			</div>
		{/if}
		{#if grid.suggested?.kind === 'release'}
			<div
				data-drop-preview
				class="pointer-events-none absolute inset-0 z-[4] border-primary bg-primary/10 border-2 border-dashed"
			></div>
		{:else}
			<!-- Only the part up to midnight belongs on the track. The floating label shows the full interval. -->
			<div
				data-drop-preview
				class="@container/marker pointer-events-none absolute z-[4] overflow-hidden rounded-md border-2 border-dashed text-[11px] leading-tight {tint.border} {tint.fill}"
				style:top={preview.box.top}
				style:left={preview.box.left}
				style:width={preview.box.width}
				style:height={preview.box.height}
				style:max-width={horizontal ? 'calc(100% - ' + preview.box.left + ')' : undefined}
				style:max-height={horizontal ? undefined : 'calc(100% - ' + preview.box.top + ')'}
			>
				<span class="px-1 @max-[2.25rem]/marker:sr-only">{minutesToTime(preview.minutes)}</span>
				{#if grid.outside && !grid.suggested}<span class="block px-1 font-medium">
						{workspace.t('ui.ws.spitex.drop_outside')}
					</span>{/if}
			</div>
		{/if}
	{/if}
	{#snippet cell(group: (typeof groups)[number])}
		<div role="gridcell" class="contents">
			{#if group.items.length > 1}
				<WeekGroup {grid} {column} {group} {activeId} />
			{:else}
				<GridBlock {grid} {column} item={group.items[0]!} active={group.items[0]!.appointment.id === activeId} />
			{/if}
		</div>
	{/snippet}
	{#if horizontal}
		<div role="row" class="contents">
			{#each groups as group (group.items[0]!.appointment.id)}
				{@render cell(group)}
			{:else}
				<div role="gridcell"></div>
			{/each}
		</div>
	{:else}
		{#each groups as group (group.items[0]!.appointment.id)}
			<div role="row" class="contents">{@render cell(group)}</div>
		{:else}
			<div role="row" class="contents"><div role="gridcell"></div></div>
		{/each}
	{/if}
</div>

<style>
	/* The arrival window: hatched, so it reads as a band to aim for and not as an appointment. */
	.arrival-window {
		background-image: repeating-linear-gradient(-45deg, rgb(16 185 129 / 0.16) 0 4px, rgb(16 185 129 / 0.04) 4px 9px);
	}
</style>
