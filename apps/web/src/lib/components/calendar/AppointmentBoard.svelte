<!--
	The calendar's board for appointments: the period's appointments in columns by status (in Spitex first the visits
	nobody has yet), sorted by time. Dragging a card, or Alt + arrow keys, sets its status; into «Offen» it gives a visit
	back, out of it the visit is taken. A click opens the appointment. Phones show one column at a time.
-->
<script lang="ts">
	import StatusBoard from '#lib/components/common/board/StatusBoard.svelte';
	import type { DropTarget } from '#lib/components/common/board/board-layout';
	import type { GridHandlers } from '#lib/features/calendar/grid-types';
	import type { CalendarModel } from '#lib/features/calendar/calendar.svelte';
	import { changeFor, columnOf, columnsFor, type BoardColumn } from '#lib/features/calendar/appointment-board';
	import type { Appointment } from '@clinks/domain/appointments';
	import { toCalendarDate } from '@clinks/domain/dates';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		model,
		handlers,
		open,
	}: {
		model: CalendarModel;
		handlers: Pick<GridHandlers, 'label' | 'detail' | 'open' | 'color' | 'assignee'>;
		/** Spitex: unassigned visits wait in «Offen». */
		open: boolean;
	} = $props();
	const workspace = useWorkspace();
	const canWrite = $derived(workspace.session.can('calendar.write'));
	const options = $derived({ open, cancelled: model.showCancelled });
	const appointments = $derived(
		model.period.shownDays
			.flatMap((date) => model.on(date))
			.toSorted((left, right) => left.start.localeCompare(right.start)),
	);
	function columnLabel(column: BoardColumn) {
		return column === 'open' ? workspace.t('ui.ws.calendar.open') : workspace.t(`ui.ws.appointment.status.${column}`);
	}

	/** Saves the new status (shown at once) and tells screen readers where the card went. */
	function move(appointment: Appointment, target: DropTarget<BoardColumn>) {
		const change = changeFor(appointment, target.status, { ...options, me: workspace.session.user?.id ?? null });
		if (!change) return null;
		const column = columnLabel(target.status);
		void model.change(appointment, change, column);
		return workspace.t('ui.ws.calendar.moved_announce', { title: model.label(appointment), column });
	}
	const columns = $derived(
		columnsFor(options).map((key) => ({
			key,
			label: columnLabel(key),
			rows: appointments.filter((appointment) => columnOf(appointment, options) === key),
		})),
	);
</script>

<StatusBoard
	model={{ columns, canWrite, open: (appointment) => handlers.open(appointment), move }}
	presentation={{
		label: workspace.t('ui.ws.planner.columns'),
		hint: workspace.t('ui.ws.calendar.board_hint'),
		cardLayout: 'grid gap-1',
	}}
>
	{#snippet children(appointment)}
		{@const detail = handlers.detail?.(appointment)}
		<span class="text-muted-foreground flex items-center gap-1.5 text-xs tabular-nums">
			<span class="size-2 shrink-0 rounded-full" style:background-color={handlers.color(appointment)} aria-hidden="true"
			></span>
			{workspace.i18n.format(toCalendarDate(appointment.start), {
				weekday: 'short',
				day: 'numeric',
				month: 'short',
			})}
			· {workspace.i18n.time(appointment.start)}
		</span>
		<span class="line-clamp-2 text-sm leading-5 font-medium">
			{handlers.label?.(appointment) ?? appointment.title}
		</span>
		<span class="text-muted-foreground truncate text-xs">
			{[detail, handlers.assignee?.(appointment) ?? workspace.t('ui.ws.calendar.unassigned')]
				.filter(Boolean)
				.join(' · ')}
		</span>
	{/snippet}
</StatusBoard>
