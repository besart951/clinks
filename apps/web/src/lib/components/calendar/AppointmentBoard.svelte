<!--
	The calendar's board for appointments: the period's appointments in columns by status (in Spitex first the visits
	nobody has yet), sorted by time. Dragging a card, or Alt + arrow keys, sets its status; into «Offen» it gives a visit
	back, out of it the visit is taken. A click opens the appointment. Phones show one column at a time.
-->
<script lang="ts">
	import { onDestroy } from 'svelte';
	import ChipChoice from '#lib/components/common/ChipChoice.svelte';
	import { BoardDrag, flip, land, type DropTarget } from '#lib/components/planner/board-drag.svelte';
	import '#lib/components/planner/board.css';
	import type { GridHandlers } from '#lib/features/calendar/grid-types';
	import type { CalendarModel } from '#lib/features/calendar/calendar.svelte';
	import { changeFor, columnOf, columnsFor, type BoardColumn } from '#lib/features/calendar/appointment-board';
	import type { Appointment } from '@clinks/domain/appointments';
	import { toCalendarDate } from '@clinks/domain/dates';
	import { MediaQuery } from 'svelte/reactivity';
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
	const columns = $derived(
		columnsFor(options).map((column) => ({
			status: column,
			key: column,
			appointments: appointments.filter((appointment) => columnOf(appointment, options) === column),
		})),
	);
	const drag = new BoardDrag<Appointment, BoardColumn>({
		canWrite: () => canWrite,
		find: (id) => model.find(id),
		move,
	});
	let board: HTMLElement;
	let announcement = $state('');
	let announceTimer: ReturnType<typeof setTimeout>;
	onDestroy(() => clearTimeout(announceTimer));

	function columnLabel(column: BoardColumn) {
		return column === 'open' ? workspace.t('ui.ws.calendar.open') : workspace.t(`ui.ws.appointment.status.${column}`);
	}

	/** Saves the new status (shown at once) and tells screen readers where the card went. */
	function move(appointment: Appointment, target: DropTarget<BoardColumn>) {
		const change = changeFor(appointment, target.status, { ...options, me: workspace.session.user?.id ?? null });
		if (!change) return;
		const column = columnLabel(target.status);
		void model.change(appointment, change, column);
		announcement = '';
		clearTimeout(announceTimer);
		announceTimer = setTimeout(() => {
			announcement = workspace.t('ui.ws.calendar.moved_announce', { title: model.label(appointment), column });
		}, 500);
	}

	/** Keyboard alternative to dragging: Alt + arrow keys move the focused card a column, which keeps its focus. */
	async function onCardKey(event: KeyboardEvent, appointment: Appointment) {
		if (!event.altKey || !canWrite || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
		const order = columns.map((column) => column.status);
		const next = order[order.indexOf(columnOf(appointment, options)) + (event.key === 'ArrowLeft' ? -1 : 1)];
		if (!next) return;
		event.preventDefault();
		// Keep the focused card at its destination while its neighbours animate.
		await flip(board, () => move(appointment, { status: next, index: 0 }), appointment.id);
		drag.bump(next);
		const card = board.querySelector<HTMLElement>(`[data-card="${appointment.id}"]`);
		card?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
		card?.querySelector('button')?.focus({ preventScroll: true });
		land(card);
	}

	type BoardItem =
		{ kind: 'card'; key: string; appointment: Appointment } | { kind: 'slot'; key: string; height: number };

	/** The column's cards, with the drop slot where the lifted card would land. */
	function items(status: BoardColumn, list: Appointment[]): BoardItem[] {
		const result: BoardItem[] = list.map((appointment) => ({ kind: 'card', key: appointment.id, appointment }));
		const target = drag.target;
		if (target?.status !== status) return result;
		const at = result.filter((item) => item.kind === 'card' && item.appointment.id !== drag.liftedId).length;
		result.splice(Math.min(target.index, at), 0, { kind: 'slot', key: 'drop-slot', height: target.height });
		return result;
	}

	/** Phones show one column at a time; the chips above jump between them and follow the swipe. */
	const wide = new MediaQuery('min-width: 48rem');
	let current = $state(0);
	let chips = $state<HTMLElement>();
	function columnWidth() {
		return board.querySelector<HTMLElement>('[data-column]')?.offsetWidth ?? board.clientWidth;
	}
	function followScroll() {
		const next = Math.round(board.scrollLeft / (columnWidth() + 12));
		if (next === current) return;
		current = next;
		chips?.children[next]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	}
</script>

<div class="mb-2 md:hidden">
	<ChipChoice
		bind:ref={chips}
		items={columns}
		selected={columns[current]?.status ?? null}
		label={workspace.t('ui.ws.planner.columns')}
		onselect={(_column, index) => board.scrollTo({ left: index * (columnWidth() + 12) })}
	>
		{#snippet chip(column)}
			{columnLabel(column.status)}
			<span class="tabular-nums opacity-70">{column.appointments.length}</span>
		{/snippet}
	</ChipChoice>
</div>
<div
	bind:this={board}
	data-board
	onscroll={followScroll}
	class="-mx-1 flex snap-x snap-mandatory scroll-px-1 motion-safe:scroll-smooth items-start gap-3 overflow-x-auto px-1 pt-1 pb-4 md:snap-none"
	{@attach (node) => drag.attach(node)}
>
	{#each columns as column, index (column.status)}
		{@const tabIndex = wide.current || index === current ? 0 : -1}
		{@const label = columnLabel(column.status)}
		<section
			data-column={column.status}
			aria-labelledby="board-{column.status}"
			class="flex w-full shrink-0 snap-start flex-col gap-2 rounded-xl p-2 transition-colors duration-200 md:w-[272px] {drag
				.target?.status === column.status && drag.liftedId
				? 'bg-muted ring-border ring-1 ring-inset'
				: 'bg-muted/40'}"
		>
			<header class="flex h-8 items-center gap-2 ps-2 pe-1">
				<h2 id="board-{column.status}" class="text-[13px] leading-[18px] font-medium">{label}</h2>
				<span
					class="board-count text-muted-foreground text-xs tabular-nums"
					class:board-bump={drag.bumped === column.status}
				>
					{column.appointments.length}
				</span>
			</header>
			<ol data-list class="relative flex min-h-16 flex-col gap-2" aria-label={label}>
				{#each items(column.status, column.appointments) as item (item.key)}
					{#if item.kind === 'slot'}
						<li
							aria-hidden="true"
							class="bg-background/60 border-foreground/20 rounded-lg border border-dashed"
							style:height="{item.height}px"
						></li>
					{:else}
						{@const appointment = item.appointment}
						{@const detail = handlers.detail?.(appointment)}
						<li data-card={appointment.id} class="board-item">
							<button
								tabindex={tabIndex}
								type="button"
								class="board-card bg-card hover:border-input focus-visible:outline-ring grid w-full gap-1 rounded-lg border p-3 text-start shadow-xs hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2"
								onclick={() => handlers.open(appointment)}
								onkeydown={(event) => onCardKey(event, appointment)}
								aria-keyshortcuts={canWrite ? 'Alt+ArrowLeft Alt+ArrowRight' : undefined}
								aria-describedby={canWrite ? 'appointment-board-hint' : undefined}
							>
								<span class="text-muted-foreground flex items-center gap-1.5 text-xs tabular-nums">
									<span
										class="size-2 shrink-0 rounded-full"
										style:background-color={handlers.color(appointment)}
										aria-hidden="true"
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
							</button>
						</li>
					{/if}
				{/each}
			</ol>
		</section>
	{/each}
</div>
{#if canWrite}<p id="appointment-board-hint" class="sr-only">{workspace.t('ui.ws.calendar.board_hint')}</p>{/if}
<p role="status" class="sr-only">{announcement}</p>
