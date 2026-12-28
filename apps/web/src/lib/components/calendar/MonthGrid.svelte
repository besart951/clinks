<script lang="ts" module>
	import type { Snippet } from 'svelte';
	import type { Appointment } from '@clinks/domain/appointments';
	import type { CalendarDate } from '@clinks/domain/records';

	export interface MonthHandlers {
		/** What a day holds without a time (tasks due that day), above its appointments. */
		allDay?: Snippet<[CalendarDate]>;
		appointmentsOn(date: CalendarDate): Appointment[];
		label?(appointment: Appointment): string;
		color(appointment: Appointment): string;
		open(appointment: Appointment): void;
		day(date: CalendarDate): void;
		/** Hides an ISO weekday (1 = Monday); the button shows when the weekday's header is hovered. */
		hideWeekday?(weekday: number): void;
	}
</script>

<script lang="ts">
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import { isoWeekday, today } from '@clinks/domain/dates';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { appointmentPress, GridPress } from '#lib/features/calendar/press';

	/** `days` are the weeks of the month without hidden weekdays, so each row has as many days as there are columns. */
	let {
		days,
		anchor,
		handlers,
		selectedId = $bindable(null),
	}: {
		days: CalendarDate[];
		anchor: CalendarDate;
		handlers: MonthHandlers;
		/** The marked appointment, as in the time grid: a click marks it, a double click opens it. */
		selectedId?: string | null;
	} = $props();
	const workspace = useWorkspace();
	const input = new GridPress();
	const weekdays = $derived([...new Set(days.map(isoWeekday))].sort());
	const headers = $derived(
		weekdays.map((weekday) => {
			const sample = days.find((day) => isoWeekday(day) === weekday)!;
			return { weekday, name: workspace.i18n.format(sample, { weekday: 'short' }) };
		}),
	);

	function press(event: MouseEvent, appointment: Appointment) {
		if (appointmentPress(input.source(event), selectedId === appointment.id) === 'open') handlers.open(appointment);
		else selectedId = appointment.id;
	}
</script>

<div {@attach (frame) => input.watch(frame)} class="mobile-panel overflow-hidden rounded-xl border">
	<div
		class="grid border-b text-center text-xs font-medium"
		style:grid-template-columns="repeat({weekdays.length}, minmax(0, 1fr))"
	>
		{#each headers as header (header.weekday)}
			<div
				class="group/head @container/weekday text-muted-foreground relative flex min-h-8 flex-col items-center justify-center py-1"
			>
				<span>{header.name}</span>
				{#if handlers.hideWeekday && weekdays.length > 1}
					<!-- Shown on hover and keyboard focus; always on touch screens, which cannot hover. -->
					<button
						type="button"
						class="hover:text-foreground hover:bg-accent grid size-6 place-items-center hide-weekday @[5rem]/weekday:absolute @[5rem]/weekday:end-1 @[5rem]/weekday:top-1/2 @[5rem]/weekday:-translate-y-1/2 rounded-md opacity-0 transition-opacity group-hover/head:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
						aria-label={workspace.t('ui.ws.calendar.hide_day', { day: header.name })}
						title={workspace.t('ui.ws.calendar.hide_day', { day: header.name })}
						onclick={() => handlers.hideWeekday?.(header.weekday)}
					>
						<EyeOff class="size-3.5" />
					</button>
				{/if}
			</div>
		{/each}
	</div>
	<div class="grid" style:grid-template-columns="repeat({weekdays.length}, minmax(0, 1fr))">
		{#each days as day (day)}
			{@const items = handlers.appointmentsOn(day)}
			<div
				class="@container min-h-14 border-r border-b px-0.5 py-1 md:min-h-24 md:px-1.5 text-xs {day.slice(0, 7) !==
				anchor.slice(0, 7)
					? 'bg-muted/40 text-muted-foreground'
					: ''} {isoWeekday(day) >= 6 ? 'bg-muted/20' : ''}"
			>
				<div class="day-heading mb-1 flex items-center justify-between gap-1">
					<button
						type="button"
						class="mx-auto @[6rem]:mx-0 day-number grid size-7 aria-current:ring-2 aria-current:ring-primary aria-current:ring-offset-1 aria-current:ring-offset-card place-items-center rounded-full hover:bg-muted {day ===
						today()
							? 'bg-primary text-primary-foreground hover:bg-primary'
							: ''}"
						onclick={() => handlers.day(day)}
						aria-current={day === anchor ? 'true' : undefined}
						aria-label={items.length
							? workspace.i18n.date(day) +
								' · ' +
								(items.length === 1
									? workspace.t('ui.ws.calendar.appointment_count_one')
									: workspace.t('ui.ws.calendar.appointment_count', { count: items.length }))
							: workspace.i18n.date(day)}
					>
						{Number(day.slice(8))}
					</button>
					{#if items.length > 3}
						{@const more = workspace.t('ui.ws.calendar.more', { count: items.length - 3 })}
						<button
							type="button"
							class="text-muted-foreground hover:text-foreground hover:bg-muted hidden min-h-6 min-w-6 items-center justify-center rounded px-1 text-end wrap-anywhere pointer-coarse:min-h-8 @[6rem]:inline-flex"
							aria-label={workspace.i18n.date(day) + ' · ' + more}
							onclick={() => handlers.day(day)}
						>
							{more}
						</button>
					{/if}
					{#if items.length}
						<span
							aria-hidden="true"
							class="flex min-h-5 w-full max-w-12 items-center justify-center gap-1 rounded-md bg-accent text-foreground font-medium tabular-nums @[6rem]:hidden"
						>
							<span class="size-1.5 shrink-0 rounded-full bg-primary"></span>{items.length}
						</span>
					{/if}
				</div>
				{#if handlers.allDay}<div class="mb-1 empty:mb-0">{@render handlers.allDay(day)}</div>{/if}
				<ul class="hidden space-y-0.5 @[6rem]:block">
					{#each items.slice(0, 3) as appointment (appointment.id)}
						<li>
							<button
								class="hover:bg-muted flex min-h-6 pointer-coarse:min-h-8 w-full items-center gap-1 truncate rounded px-1 text-left {selectedId ===
								appointment.id
									? 'ring-primary bg-muted ring-2'
									: ''}"
								aria-current={selectedId === appointment.id ? true : undefined}
								onclick={(event) => press(event, appointment)}
								onkeydown={(event) => {
									if (event.key === 'Escape' && selectedId === appointment.id) selectedId = null;
								}}
							>
								<span class="size-1.5 shrink-0 rounded-full" style:background-color={handlers.color(appointment)}
								></span>
								<span class="shrink-0 tabular-nums">
									{workspace.i18n.time(appointment.start)}<span class="sr-only">
										–{workspace.i18n.time(appointment.end)}
									</span>
								</span>
								<span class="truncate font-medium" class:line-through={appointment.status === 'cancelled'}>
									{#if appointment.status === 'cancelled'}<span class="sr-only">
											{workspace.t('ui.ws.appointment.status.cancelled')}
										</span>{/if}{handlers.label?.(appointment) ?? appointment.title}
								</span>
							</button>
						</li>
					{/each}
				</ul>
			</div>
		{/each}
	</div>
</div>

<style>
	@media (width < 48rem) {
		/* The entire weekday heading is available until the eye moves beside the weekday. */
		.hide-weekday::after {
			content: '';
			position: absolute;
			inset: 0;
		}
		@container weekday (width >= 5rem) {
			.hide-weekday::after {
				inset-block: -0.625rem;
				inset-inline: -1rem -0.25rem;
			}
		}
	}

	/* The date and appointment count open the same day. Leave the tasks below them independently operable. */
	@container (width < 6rem) {
		.day-heading {
			position: relative;
			flex-direction: column;
			justify-content: flex-start;
			min-height: 3.5rem;
			margin: -0.25rem -0.125rem;
			padding: 0.5rem 0.125rem 0.25rem;
		}

		.day-number::after {
			content: '';
			position: absolute;
			inset: 0;
		}
	}
</style>
