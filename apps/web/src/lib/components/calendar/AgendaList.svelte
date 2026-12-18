<!--
	The calendar's list: the period's appointments day by day, each a row with the time, the person first, then
	the service, and who is assigned; the tasks due that day come first, without a time. A row opens the appointment
	or the task. Days with nothing are left out; an empty period says so once.
-->
<script lang="ts">
	import CalendarX from '@lucide/svelte/icons/calendar-x-2';
	import Circle from '@lucide/svelte/icons/circle';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import type { GridHandlers } from '#lib/features/calendar/grid-types';
	import { minutesBetween, today } from '@clinks/domain/dates';
	import type { Appointment } from '@clinks/domain/appointments';
	import type { CalendarDate } from '@clinks/domain/records';
	import type { Task } from '@clinks/domain/tasks';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		anchor,
		days,
		handlers,
		ontask,
	}: {
		anchor?: CalendarDate;
		days: readonly { date: CalendarDate; appointments: Appointment[]; tasks?: readonly Task[] }[];
		handlers: Pick<GridHandlers, 'label' | 'detail' | 'open' | 'color' | 'assignee'>;
		ontask?: (task: Task) => void;
	} = $props();
	const workspace = useWorkspace();
	const shown = $derived(days.filter((day) => day.appointments.length + (day.tasks?.length ?? 0) > 0));

	/** «3 Termine · 1 Aufgabe»: only what the day has. */
	function count(day: (typeof days)[number]) {
		const appointments = day.appointments.length;
		const tasks = day.tasks?.length ?? 0;
		return [
			appointments === 1
				? workspace.t('ui.ws.calendar.appointment_count_one')
				: appointments > 1
					? workspace.t('ui.ws.calendar.appointment_count', { count: appointments })
					: null,
			tasks === 1
				? workspace.t('ui.ws.calendar.task_count_one')
				: tasks > 1
					? workspace.t('ui.ws.calendar.task_count', { count: tasks })
					: null,
		]
			.filter(Boolean)
			.join(' · ');
	}
</script>

{#if shown.length === 0}
	<EmptyState icon={CalendarX} title={workspace.t('ui.ws.calendar.list_empty')} />
{:else}
	<div class="space-y-6">
		{#each shown as day (day.date)}
			<section aria-labelledby="agenda-{day.date}">
				<h3
					aria-current={day.date === anchor ? 'true' : undefined}
					id="agenda-{day.date}"
					class="mb-2 flex aria-current:border-s-2 aria-current:border-primary aria-current:ps-2 items-baseline gap-2 text-sm font-semibold {day.date ===
					today()
						? 'text-primary'
						: ''}"
				>
					{workspace.i18n.format(day.date, { weekday: 'long', day: 'numeric', month: 'long' })}
					{#if day.date === today()}<span class="text-xs font-medium">{workspace.t('ui.ws.calendar.today')}</span>{/if}
					<span class="text-muted-foreground ms-auto text-xs font-normal">{count(day)}</span>
				</h3>
				<ul class="bg-card divide-y rounded-xl border">
					{#each day.tasks ?? [] as task (task.id)}
						{@const done = task.status === 'done'}
						<li>
							<button
								type="button"
								class="hover:bg-accent focus-visible:ring-ring/50 grid w-full grid-cols-[3.5rem_4px_minmax(0,1fr)] items-start gap-3 px-3 py-2.5 text-start outline-none focus-visible:ring-[3px]"
								onclick={() => ontask?.(task)}
							>
								<span class="text-muted-foreground flex items-center gap-1 text-xs leading-5">
									{#if done}<CircleCheck class="size-3.5" aria-hidden="true" />{:else}<Circle
											class="size-3.5"
											aria-hidden="true"
										/>{/if}{workspace.t('ui.ws.calendar.task')}
								</span>
								<span
									class="border-muted-foreground/40 h-full min-h-8 rounded-full border border-dashed"
									aria-hidden="true"
								></span>
								<span class="grid min-w-0 gap-0.5">
									<span class="truncate text-sm font-medium {done ? 'text-muted-foreground line-through' : ''}">
										{task.title}
									</span>
									<span class="text-muted-foreground truncate text-xs">
										{workspace.t(`ui.ws.task.status.${task.status}`)} · {workspace.t(
											`ui.ws.task.priority.${task.priority}`,
										)}
									</span>
								</span>
							</button>
						</li>
					{/each}
					{#each day.appointments as appointment (appointment.id)}
						{@const cancelled = appointment.status === 'cancelled'}
						{@const assignee = handlers.assignee?.(appointment)}
						<li>
							<button
								type="button"
								class="hover:bg-accent focus-visible:ring-ring/50 grid w-full grid-cols-[3.5rem_4px_minmax(0,1fr)] items-start gap-3 px-3 py-2.5 text-start outline-none focus-visible:ring-[3px] {cancelled
									? 'opacity-60'
									: ''}"
								onclick={() => handlers.open(appointment)}
							>
								<span class="text-sm leading-tight tabular-nums">
									<b class="block font-semibold {cancelled ? 'line-through' : ''}">
										{workspace.i18n.time(appointment.start)}<span class="sr-only">
											–{workspace.i18n.time(appointment.end)}
										</span>
									</b>
									<span class="text-muted-foreground block text-xs">
										{minutesBetween(appointment.start, appointment.end)} min
									</span>
								</span>
								<span
									class="h-full min-h-8 rounded-full"
									style:background-color={handlers.color(appointment)}
									aria-hidden="true"
								></span>
								<span class="grid min-w-0 gap-0.5">
									<span class="truncate text-sm font-medium {cancelled ? 'line-through' : ''}">
										{handlers.label?.(appointment) ?? appointment.title}
									</span>
									<span class="text-muted-foreground truncate text-xs">
										{[handlers.detail?.(appointment), assignee ?? workspace.t('ui.ws.calendar.unassigned')]
											.filter(Boolean)
											.join(' · ')}
									</span>
									{#if cancelled}<span class="text-muted-foreground text-xs">
											{workspace.t('ui.ws.appointment.status.cancelled')}
										</span>{/if}
								</span>
							</button>
						</li>
					{/each}
				</ul>
			</section>
		{/each}
	</div>
{/if}
