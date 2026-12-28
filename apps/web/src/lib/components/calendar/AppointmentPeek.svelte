<script lang="ts">
	import type { Appointment } from '@clinks/domain/appointments';
	import { toCalendarDate } from '@clinks/domain/dates';
	import { useWorkspace } from '#lib/workspace.svelte';
	import MapLink from '#lib/components/common/MapLink.svelte';
	import type { GridHandlers } from '#lib/features/calendar/grid-types';
	import { serviceLabel } from '#lib/features/calendar/appointment-heading';

	let {
		appointment,
		color,
		handlers,
		titleId,
		hint = true,
	}: {
		appointment: Appointment;
		color: string;
		handlers: GridHandlers;
		/** The title's id, for a sheet named by it. */
		titleId?: string;
		/** «Doppelklick öffnet den Termin.»: not in the touch sheet, which has its own button. */
		hint?: boolean;
	} = $props();
	const workspace = useWorkspace();
	const minutes = $derived(
		Math.round((new Date(appointment.end).getTime() - new Date(appointment.start).getTime()) / 60000),
	);
	const service = $derived(serviceLabel(workspace, appointment));
	/** «Behandlung», or «Behandlung · Erledigt» once it is no longer just planned. */
	function kindLabel(appointment: Appointment) {
		const kind = workspace.t(`ui.ws.calendar.kind_${appointment.kind}`);
		return appointment.status === 'planned'
			? kind
			: `${kind} · ${workspace.t(`ui.ws.appointment.status.${appointment.status}`)}`;
	}
</script>

<div class="flex items-start gap-2">
	<span class="mt-1.5 size-2.5 shrink-0 rounded-full" style:background-color={color}></span>
	<div class="min-w-0">
		<p id={titleId} class="leading-snug font-medium {appointment.status === 'cancelled' ? 'line-through' : ''}">
			{handlers.label?.(appointment) ?? appointment.title}
		</p>
		<p class="text-muted-foreground text-xs tabular-nums">
			{workspace.i18n.format(toCalendarDate(appointment.start), { weekday: 'short', day: 'numeric', month: 'short' })} ·
			{workspace.i18n.time(appointment.start)}–{workspace.i18n.time(appointment.end)} ·
			{workspace.t('ui.ws.calendar.peek.duration', { minutes })}
		</p>
	</div>
</div>
<dl class="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
	<dt class="text-muted-foreground">{workspace.t('ui.ws.calendar.kind')}</dt>
	<dd>{kindLabel(appointment)}</dd>
	<dt class="text-muted-foreground">{workspace.t('ui.ws.calendar.assignee')}</dt>
	<dd>{handlers.assignee(appointment) ?? workspace.t('ui.ws.calendar.open')}</dd>
	{#if service}
		<dt class="text-muted-foreground">{workspace.t('ui.ws.calendar.service')}</dt>
		<dd>{service}</dd>
	{/if}
	{#if appointment.arrivalWindow}
		<dt class="text-muted-foreground">{workspace.t('ui.ws.calendar.peek.arrival')}</dt>
		<dd class="tabular-nums">{appointment.arrivalWindow.from}–{appointment.arrivalWindow.to}</dd>
	{/if}
	{#if appointment.location}
		<dt class="text-muted-foreground max-md:self-center">{workspace.t('ui.ws.calendar.location')}</dt>
		<dd class="flex items-center gap-1 md:items-start">
			<span class="min-w-0 md:pt-0.5">{appointment.location}</span>
			<MapLink place={appointment.location} class="md:-my-0.5" />
		</dd>
	{/if}
	{#if appointment.notes}
		<dt class="text-muted-foreground">{workspace.t('ui.ws.calendar.peek.notes')}</dt>
		<dd class="line-clamp-3">{appointment.notes}</dd>
	{/if}
</dl>
{#if handlers.mark?.(appointment)}
	<p class="mt-3 flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
		<span class="size-1.5 rounded-full bg-amber-500" aria-hidden="true"></span>{handlers.mark(appointment)}
	</p>
{/if}
{#if hint}<p class="text-muted-foreground mt-3 border-t pt-2 text-xs">
		{workspace.t('ui.ws.calendar.peek.open_hint')}
	</p>{/if}
