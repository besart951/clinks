<!-- On a phone, above a single day: the week's days to tap, with a dot where something is planned. -->
<script lang="ts">
	import { isoWeekday, startOfWeek, today, weekDays } from '@clinks/domain/dates';
	import type { CalendarModel } from '#lib/features/calendar/calendar.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { model }: { model: CalendarModel } = $props();
	const workspace = useWorkspace();
	const period = $derived(model.period);
	const days = $derived(period.withoutHidden(weekDays(startOfWeek(model.anchor), 7)));
</script>

<div class="grid auto-cols-fr grid-flow-col gap-1" role="group" aria-label={workspace.t('ui.ws.calendar.view_week')}>
	{#each days as day (day)}
		{@const selected = day === model.anchor}
		{@const busy = model.on(day).length > 0}
		<button
			type="button"
			class="flex min-h-14 flex-col items-center justify-center rounded-xl border text-xs transition-colors {selected
				? 'border-primary bg-primary text-primary-foreground'
				: day === today()
					? 'border-primary/50 text-primary max-md:bg-card'
					: 'hover:bg-accent max-md:bg-card'} {isoWeekday(day) >= 6 && !selected ? 'text-muted-foreground' : ''}"
			aria-pressed={selected}
			aria-current={day === today() ? 'date' : undefined}
			aria-label={workspace.i18n.format(day, { weekday: 'long', day: 'numeric', month: 'long' })}
			onclick={() => period.setAnchor(day)}
		>
			<span>{workspace.i18n.format(day, { weekday: 'short' })}</span>
			<span class="text-sm font-semibold tabular-nums">{Number(day.slice(8))}</span>
			<span
				class="size-1 rounded-full {busy ? (selected ? 'bg-primary-foreground' : 'bg-primary') : ''}"
				aria-hidden="true"
			></span>
		</button>
	{/each}
</div>
