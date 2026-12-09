<!--
	The calendar's list: the period's appointments day by day, each a row with the time, the person first, then
	the service, and who is assigned. A row opens the appointment like a block in the grid. Days without appointments
	are left out; an empty period says so once.
-->
<script lang="ts">
	import CalendarX from '@lucide/svelte/icons/calendar-x-2';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import type { GridHandlers } from '#lib/components/calendar/TimeGrid.svelte';
	import { minutesBetween, today } from '@clinks/domain/dates';
	import type { Appointment, CalendarDate } from '@clinks/domain/types';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		days,
		handlers,
	}: {
		days: readonly { date: CalendarDate; appointments: Appointment[] }[];
		handlers: Pick<GridHandlers, 'label' | 'detail' | 'open' | 'color' | 'assignee'>;
	} = $props();
	const workspace = useWorkspace();
	const shown = $derived(days.filter((day) => day.appointments.length > 0));
</script>

{#if shown.length === 0}
	<EmptyState icon={CalendarX} title={workspace.t('ui.ws.calendar.list_empty')} />
{:else}
	<div class="space-y-6">
		{#each shown as day (day.date)}
			<section aria-labelledby="agenda-{day.date}">
				<h3
					id="agenda-{day.date}"
					class="mb-2 flex items-baseline gap-2 text-sm font-semibold {day.date === today() ? 'text-primary' : ''}"
				>
					{workspace.i18n.format(day.date, { weekday: 'long', day: 'numeric', month: 'long' })}
					{#if day.date === today()}<span class="text-xs font-medium">{workspace.t('ui.ws.calendar.today')}</span>{/if}
					<span class="text-muted-foreground ms-auto text-xs font-normal">
						{day.appointments.length === 1
							? workspace.t('ui.ws.calendar.appointment_count_one')
							: workspace.t('ui.ws.calendar.appointment_count', { count: day.appointments.length })}
					</span>
				</h3>
				<ul class="bg-card divide-y rounded-xl border">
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
										{workspace.i18n.time(appointment.start)}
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
