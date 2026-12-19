<!--
	One appointment on a time grid. The start in the block's ink with the assignee's initials (or «Offen») beside it,
	then the name and a quiet detail; `compact` keeps it to one line. Open ones are dashed. The rest is in the info card
	on hover (a finger gets the sheet instead). Editable blocks drag onto another time or column and resize by their
	edges or with Alt + arrows.
-->
<script lang="ts">
	import type { PositionedAppointment } from '@clinks/domain/layout';
	import { personBadge } from '@clinks/ui/kit/avatar';
	import * as HoverCard from '@clinks/ui/components/ui/hover-card';
	import AppointmentPeek from './AppointmentPeek.svelte';
	import { dayStartMinutes } from '#lib/features/calendar/calendar.svelte';
	import { clock } from '#lib/features/calendar/grid-scale.svelte';
	import type { GridColumn } from '#lib/features/calendar/grid-types';
	import type { TimeGridModel } from '#lib/features/calendar/time-grid.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		grid,
		column,
		item,
		active,
	}: { active: boolean; grid: TimeGridModel; column: GridColumn; item: PositionedAppointment } = $props();
	const workspace = useWorkspace();
	const { handlers, scale, selection } = $derived(grid);
	const appointment = $derived(item.appointment);
	const start = $derived(workspace.i18n.time(appointment.start));
	const color = $derived(handlers.color(appointment));
	const live = $derived(grid.resizing?.id === appointment.id ? grid.resizing : null);
	const mark = $derived(handlers.mark?.(appointment) ?? null);
	const short = $derived(handlers.short?.(appointment) ?? null);
	const name = $derived(handlers.label?.(appointment) ?? appointment.title);
	const detail = $derived(handlers.detail?.(appointment) ?? null);
	const marked = $derived(selection.selectedId === appointment.id);
	/** The edge keeps the person's colour. Mix the time towards the text even for very pale or dark avatars. */
	const ink = $derived(`color-mix(in oklab, ${color} 40%, var(--foreground))`);
	const box = $derived(
		scale.place(
			live ? live.start - dayStartMinutes : item.top,
			live ? live.end - live.start : item.height,
			item.lane,
			item.lanes,
		),
	);
	const keys = $derived(
		`Alt+${scale.earlierKey} Alt+${scale.laterKey} Alt+Shift+${scale.earlierKey} Alt+Shift+${scale.laterKey}`,
	);

	/**
	 * The hover card's trigger props minus its button semantics: the appointment opens its sheet on a double click, so it
	 * must not announce a popup or an expanded state. The card is described as a tooltip instead.
	 */
	function cardEvents(props: Record<string, unknown>) {
		const {
			role: _role,
			'aria-haspopup': _popup,
			'aria-expanded': _expanded,
			'aria-controls': _controls,
			...rest
		} = props;
		return rest;
	}
</script>

<HoverCard.Root
	bind:open={() => grid.peek === appointment.id, (open) => grid.setPeek(appointment.id, open)}
	openDelay={500}
	closeDelay={100}
>
	<HoverCard.Trigger>
		{#snippet child({ props })}
			<button
				{...cardEvents(props)}
				data-entry-id={appointment.id}
				tabindex={active ? 0 : -1}
				aria-describedby={grid.peek === appointment.id ? `peek-${appointment.id}` : undefined}
				aria-current={marked ? true : undefined}
				type="button"
				draggable={grid.editable && !live}
				ondragstart={(event) => grid.dragStart(event, appointment)}
				ondragend={() => grid.dragEnd()}
				onmouseenter={() => (grid.pointed = appointment)}
				onmouseleave={() => (grid.pointed = null)}
				onclick={(event) => grid.appointmentClick(event, appointment)}
				onkeydown={(event) => grid.appointmentKey(event, appointment, column)}
				aria-keyshortcuts={grid.editable ? keys : undefined}
				class="entry group/appointment absolute z-[3] overflow-hidden rounded-md text-left leading-tight shadow-xs transition-opacity hover:z-[6] hover:shadow-md focus-visible:z-[6] {grid.density ===
				'comfort'
					? 'px-2 py-1 text-xs'
					: 'px-1.5 py-0.5 text-[11px]'} {appointment.assigneeId === null
					? 'border border-l-[3px] border-dashed'
					: 'border-l-[3px]'} {appointment.status === 'cancelled' ? 'line-through opacity-50' : ''} {selection.dragging
					?.id === appointment.id
					? 'opacity-40'
					: ''} {live ? 'z-[7] shadow-md ring-2 ring-[var(--ring)]' : ''} {marked ? 'ring-primary z-[6] ring-2' : ''}"
				style:top={box.top}
				style:left={box.left}
				style:width={box.width}
				style:height={box.height}
				style:border-color={color}
				style:background-color="color-mix(in oklab, {color} 12%, var(--background))"
				aria-label="{start}–{workspace.i18n.time(appointment.end)} {name}{detail ? `, ${detail}` : ''}{mark
					? ` (${mark})`
					: ''}"
			>
				{#if mark}<span
						class="flag absolute end-1 top-1 size-1.5 bg-warning rounded-full"
						title={mark}
						aria-hidden="true"
					></span>{/if}
				{#if grid.density === 'compact'}
					<span class="compact flex min-w-0 items-baseline gap-1 {mark ? 'pe-2.5' : ''}">
						<span class="shrink-0 font-semibold tabular-nums" style:color={ink}>
							{start}
						</span>
						<span class="min-w-0 truncate font-medium">{name}</span>
						{#if short}<span class="ms-auto shrink-0 text-[10px] font-semibold" style:color={ink}>{short}</span>{/if}
					</span>
				{:else}
					<span
						class:extended={start.length > 5}
						class="timing flex min-w-0 items-baseline justify-between gap-1 {mark ? 'pe-2.5' : ''}"
					>
						<span class="min-w-0 truncate font-semibold tabular-nums" style:color={ink}>
							{start}
						</span>
						{#if short}<span class="truncate text-[10px] font-semibold tracking-wide" style:color={ink}>
								{short}
							</span>{/if}
					</span>
					<span class="person block truncate font-semibold {mark ? 'pe-2.5' : ''}">{name}</span>
					{#if !live && detail}<span class="service text-muted-foreground block truncate">{detail}</span>{/if}
				{/if}
				<span class="initials hidden text-center font-semibold" aria-hidden="true">{personBadge(name).initials}</span>
				{#if live}
					<span class="block truncate font-medium tabular-nums">{clock(live.start)}–{clock(live.end)}</span>
				{/if}
				{#if grid.editable && appointment.status !== 'cancelled'}
					{#each ['start', 'end'] as const as edge (edge)}
						<span
							aria-hidden="true"
							class="handle absolute flex touch-none items-center justify-center opacity-0 group-hover/appointment:opacity-100 group-focus-visible/appointment:opacity-100 {marked ||
							live
								? 'opacity-100'
								: '[@media(hover:none)]:pointer-events-none'} {scale.horizontal
								? `inset-y-0 w-2 cursor-ew-resize ${edge === 'start' ? 'left-0' : 'right-0'}`
								: `inset-x-0 h-2 cursor-ns-resize ${edge === 'start' ? 'top-0' : 'bottom-0'}`}"
							onpointerdown={(event) => grid.startResize(event, appointment, column, edge)}
						>
							<span class="rounded-full bg-current opacity-40 {scale.horizontal ? 'h-6 w-1' : 'mt-0.5 h-1 w-6'}"></span>
						</span>
					{/each}
				{/if}
			</button>
		{/snippet}
	</HoverCard.Trigger>
	<HoverCard.Content
		id="peek-{appointment.id}"
		role="tooltip"
		side={scale.horizontal || scale.width < 768 ? 'bottom' : 'right'}
		collisionPadding={8}
		class="max-w-[calc(100vw-1rem)]"
		align="start"
	>
		<AppointmentPeek {appointment} {color} {handlers} />
	</HoverCard.Content>
</HoverCard.Root>

<style>
	/* Explicitly sized by the grid. A short block can fit a name but not a second line. */
	.entry {
		container: slot / size;
	}
	@container slot (height < 1.8rem) {
		.timing {
			display: none;
		}
		.initials {
			max-height: 1.25em;
			overflow: hidden;
		}
	}
	@container slot (height < 1.8rem) and (width >= 7rem) {
		.timing {
			display: inline-flex;
			vertical-align: middle;
			width: 2.5rem;
			padding-inline-end: 0;
		}
		.timing > :nth-child(2) {
			display: none;
		}
		.person {
			display: inline-block;
			vertical-align: middle;
			max-width: calc(100% - 2.75rem);
		}
		/* A twelve-hour start also carries AM or PM. */
		.timing.extended {
			width: 4rem;
		}
		.timing.extended + .person {
			max-width: calc(100% - 4.25rem);
		}
	}
	@container slot (height < 2.7rem) {
		.service {
			display: none;
		}
	}
	@container slot (width < 9rem) {
		.compact > :nth-child(3) {
			display: none;
		}
	}
	@container slot (width < 7rem) {
		.compact > :first-child {
			display: none;
		}
	}
	@container slot (width < 7rem) and (height >= 2.7rem) {
		.person {
			white-space: normal;
			display: -webkit-box;
			-webkit-box-orient: vertical;
			-webkit-line-clamp: 2;
			line-clamp: 2;
		}
		.service {
			display: none;
		}
	}
	/* A half-hour visit can be just 34 px wide. Keep its duration to scale and its full label on the button. */
	@container slot (width < 5rem) {
		.timing > :nth-child(2) {
			display: none;
		}
	}
	@container slot (width < 3.5rem) {
		.timing {
			margin-inline: -0.3125rem;
			font-size: 0.625rem;
			justify-content: center;
		}
		.flag ~ .timing {
			display: none;
		}
		.person {
			text-align: center;
		}
	}
	@container slot (width < 2.25rem) {
		.timing.extended,
		.compact,
		.person,
		.service {
			display: none;
		}
		.initials {
			display: block;
			margin-inline: -0.3125rem;
			overflow-wrap: anywhere;
		}
	}
	@container slot (width < 1.1875rem) {
		.timing {
			display: none;
		}
	}
</style>
