<!--
	The period a view shows (Tag · Woche · Monat): a second axis beside the views, so a segmented row of buttons
	rather than more tabs. Only the units the view offers; none when it offers one.
-->
<script lang="ts">
	import Segments from '#lib/components/common/Segments.svelte';
	import type { CalendarUnit } from '#lib/features/calendar/calendar-views';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		units,
		value,
		onchange,
	}: { units: readonly CalendarUnit[]; value: CalendarUnit; onchange: (unit: CalendarUnit) => void } = $props();
	const workspace = useWorkspace();
	const labels = {
		day: 'ui.ws.calendar.view_day',
		week: 'ui.ws.calendar.view_week',
		month: 'ui.ws.calendar.view_month',
	} satisfies Record<CalendarUnit, string>;
</script>

<Segments
	label={workspace.t('ui.ws.calendar.unit_label')}
	options={units.map((unit) => ({ value: unit, label: workspace.t(labels[unit]) }))}
	{value}
	{onchange}
/>
