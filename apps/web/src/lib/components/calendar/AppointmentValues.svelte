<!--
	An appointment for someone who may only read the calendar: who, what, when and where as text instead of a locked
	form. The place keeps its map link; the dialog's footer still links the contact and the invoice.
-->
<script lang="ts">
	import MapLink from '#lib/components/common/MapLink.svelte';
	import ValueList from '#lib/components/common/ValueList.svelte';
	import { serviceLabel } from '#lib/features/calendar/appointment-heading';
	import type { Appointment } from '@clinks/domain/appointments';
	import { toCalendarDate } from '@clinks/domain/dates';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		appointment,
		contact,
		assignee,
	}: { appointment: Appointment; contact: string | null; assignee: string | null } = $props();
	const workspace = useWorkspace();
	const care = $derived(appointment.kind === 'spitex');
	const when = $derived(
		`${workspace.i18n.format(toCalendarDate(appointment.start), { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}, ${workspace.i18n.time(appointment.start)}–${workspace.i18n.time(appointment.end)}`,
	);
</script>

{#snippet place()}
	<span class="flex items-center gap-1 md:items-start">
		<span class="min-w-0 md:pt-0.5">{appointment.location}</span>
		<MapLink place={appointment.location} class="md:-my-0.5" />
	</span>
{/snippet}

<div class="px-6 py-5">
	<ValueList
		columns={2}
		items={[
			{ label: workspace.t(care ? 'ui.ws.calendar.client' : 'ui.ws.calendar.contact'), value: contact },
			{ label: workspace.t('ui.ws.calendar.kind'), value: workspace.t(`ui.ws.calendar.kind_${appointment.kind}`) },
			{ label: workspace.t(care ? 'ui.ws.spitex.activity' : 'ui.ws.calendar.title'), value: appointment.title },
			{ label: workspace.t('ui.ws.calendar.service'), value: serviceLabel(workspace, appointment) },
			{ label: workspace.t('ui.ws.status'), value: workspace.t(`ui.ws.appointment.status.${appointment.status}`) },
			{
				label: workspace.t('ui.ws.calendar.assignee'),
				value: assignee ?? workspace.t(care ? 'ui.ws.calendar.open' : 'ui.ws.calendar.unassigned'),
			},
			{ label: workspace.t('ui.ws.calendar.date_time'), value: when, long: true },
			{
				label: workspace.t('ui.ws.calendar.arrival_window'),
				value: appointment.arrivalWindow && `${appointment.arrivalWindow.from}–${appointment.arrivalWindow.to}`,
				long: true,
			},
			{ label: workspace.t('ui.ws.calendar.location'), content: appointment.location ? place : undefined, long: true },
			{ label: workspace.t('ui.ws.field.notes'), value: appointment.notes, long: true },
		]}
	/>
</div>
