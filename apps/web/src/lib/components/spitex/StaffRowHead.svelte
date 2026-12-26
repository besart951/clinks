<!--
	A person's row label in the tour plan, as wide as the label column allows: the avatar ringed in their colour, the
	name as a link, the day's hours against the target with a bar (red when over) and, when wide, the week's hours.
	Narrow, only the avatar shows, and the rest is in a tooltip.
-->
<script lang="ts">
	import * as Tooltip from '@clinks/ui/components/ui/tooltip';
	import { personBadge } from '@clinks/ui/kit/avatar';
	import type { GridColumn } from '#lib/features/calendar/grid-types';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import { dayLoad, dayTargetMinutes, workHours } from '#lib/features/spitex/load';
	import type { LabelDetail } from '#lib/features/spitex/plan-layout.svelte';
	import type { PlanningModel } from '#lib/features/spitex/planning.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		column,
		model,
		person,
		detail,
	}: { column: GridColumn; model: PlanningModel; person: Person | undefined; detail: LabelDetail } = $props();
	const workspace = useWorkspace();
	const userId = $derived(column.assigneeId!);
	const minutes = $derived(model.minutesFor(userId, model.date));
	const load = $derived(dayLoad(minutes));
	const week = $derived(model.weekMinutesFor(userId));
	const color = $derived(person?.avatarColor ?? '#a1a1aa');
</script>

<Tooltip.Root disabled={detail === 'full'}>
	<Tooltip.Trigger>
		{#snippet child({ props })}
			<div
				{...props}
				class="@container/staff flex w-full min-w-0 items-center gap-2.5 text-start {detail === 'avatar'
					? 'justify-center'
					: ''}"
			>
				{#if detail === 'avatar'}
					<!-- Only the avatar: it is the link, with the load as its ring's fill. -->
					<a
						href={column.href}
						class="grid size-8 shrink-0 place-items-center rounded-full border-2 text-[11px] font-semibold"
						style:border-color={load.over ? 'var(--destructive)' : color}
						style:background-color="color-mix(in oklab, {color} 12%, var(--background))"
						aria-label="{column.label}, {column.sublabel}"
					>
						{personBadge(column.label).initials}
					</a>
				{:else}
					<span
						class="hidden size-8 shrink-0 place-items-center rounded-full border-2 text-[11px] font-semibold @min-[7.25rem]/staff:grid"
						style:border-color={color}
						style:background-color="color-mix(in oklab, {color} 12%, var(--background))"
						aria-hidden="true"
					>
						{personBadge(column.label).initials}
					</span>
					<div class="min-w-0 flex-1">
						<a class="block truncate text-sm font-medium hover:underline" href={column.href}>{column.label}</a>
						<p class="text-muted-foreground flex justify-between gap-2 text-[11px] whitespace-nowrap tabular-nums">
							<span class={load.over ? 'text-destructive font-semibold' : ''}>
								{workHours(minutes)} / {workHours(dayTargetMinutes)} h
							</span>
							{#if detail === 'full'}<span class="shrink-0 max-sm:hidden">
									{workspace.t('ui.ws.spitex.week_hours', { time: workHours(week) })}
								</span>{/if}
						</p>
						<div class="bg-muted mt-1 h-1 overflow-hidden rounded-full" aria-hidden="true">
							<div
								class="h-full rounded-full"
								style:width="{load.share * 100}%"
								style:background-color={load.over ? 'var(--destructive)' : color}
							></div>
						</div>
					</div>
				{/if}
			</div>
		{/snippet}
	</Tooltip.Trigger>
	<Tooltip.Content side="right" class="flex-col items-start gap-0.5">
		<p class="font-medium">{column.label}</p>
		<p class="tabular-nums">
			{workspace.t('ui.ws.spitex.day_hours', { time: workHours(minutes), target: workHours(dayTargetMinutes) })}
		</p>
		<p class="tabular-nums">{workspace.t('ui.ws.spitex.week_hours', { time: workHours(week) })}</p>
	</Tooltip.Content>
</Tooltip.Root>
