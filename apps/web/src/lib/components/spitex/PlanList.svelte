<!--
	The day's plan on a phone: one card per person with their visits as a list, so nothing has to shrink into a block
	of a time grid («1…», «B…»). A tap on the person opens their day and week in a sheet; a tap on a visit opens it.
-->
<script lang="ts">
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import { Button } from '@clinks/ui/components/ui/button';
	import { personBadge } from '@clinks/ui/kit/avatar';
	import type { UserId } from '@clinks/domain/ids';
	import type { Appointment } from '@clinks/domain/appointments';
	import type { GridHandlers } from '#lib/features/calendar/grid-types';
	import type { PlanningModel } from '#lib/features/spitex/planning.svelte';
	import { dayLoad, dayTargetMinutes, workHours } from '#lib/features/spitex/load';
	import { useWorkspace } from '#lib/workspace.svelte';

	interface Person {
		id: UserId;
		name: string;
		avatarColor: string;
		jobTitle?: string | null;
	}

	let {
		model,
		people,
		handlers,
		personHref,
	}: { model: PlanningModel; people: Person[]; handlers: GridHandlers; personHref: (id: UserId) => string } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	let opened = $state.raw<Person | null>(null);

	const visitsOf = (id: UserId) =>
		model.day.filter((visit) => visit.assigneeId === id).sort((left, right) => left.start.localeCompare(right.start));
	const weekMinutes = (id: UserId) => model.week.reduce((sum, day) => sum + model.minutesFor(id, day), 0);
	const time = (visit: Appointment) => workspace.i18n.time(visit.start);
</script>

{#snippet avatar(person: Person, over: boolean)}
	<span
		class="grid size-10 shrink-0 place-items-center rounded-full border-2 text-xs font-semibold"
		style:border-color={over ? 'var(--destructive)' : person.avatarColor}
		style:background-color="color-mix(in oklab, {person.avatarColor} 12%, var(--background))"
		aria-hidden="true"
	>
		{personBadge(person.name).initials}
	</span>
{/snippet}

<div class="grid gap-3">
	{#each people as person (person.id)}
		{@const visits = visitsOf(person.id)}
		{@const minutes = model.minutesFor(person.id, model.date)}
		{@const load = dayLoad(minutes)}
		<section class="bg-card rounded-xl border" aria-labelledby="{uid}-{person.id}">
			<button
				type="button"
				class="hover:bg-muted/50 flex min-h-14 w-full items-center gap-3 rounded-t-xl px-3 py-2 text-start"
				aria-haspopup="dialog"
				onclick={() => (opened = person)}
			>
				{@render avatar(person, load.over)}
				<span class="min-w-0 flex-1">
					<span id="{uid}-{person.id}" class="block font-medium [overflow-wrap:anywhere]">{person.name}</span>
					<span
						class="text-muted-foreground block text-xs tabular-nums {load.over ? 'text-destructive font-semibold' : ''}"
					>
						{workspace.t('ui.ws.spitex.day_hours', { time: workHours(minutes), target: workHours(dayTargetMinutes) })}
					</span>
					<span class="bg-muted mt-1 block h-1 overflow-hidden rounded-full" aria-hidden="true">
						<span
							class="block h-full rounded-full"
							style:width="{load.share * 100}%"
							style:background-color={load.over ? 'var(--destructive)' : person.avatarColor}
						></span>
					</span>
				</span>
				<ChevronRight class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
			</button>
			{#if visits.length > 0}
				<ul class="divide-y border-t">
					{#each visits as visit (visit.id)}
						{@const mark = handlers.mark?.(visit) ?? null}
						{@const detail = handlers.detail?.(visit) ?? null}
						<li>
							<button
								type="button"
								class="hover:bg-muted/50 grid min-h-11 w-full grid-cols-[minmax(3.25rem,max-content)_minmax(0,1fr)] items-start gap-3 px-3 py-2.5 text-start text-sm {visit.status ===
								'cancelled'
									? 'opacity-60'
									: ''}"
								onclick={() => handlers.open(visit)}
							>
								<span class="leading-tight whitespace-nowrap tabular-nums">
									<time datetime={visit.start} class="block font-semibold">{time(visit)}</time>
									<time datetime={visit.end} class="text-muted-foreground block text-xs">
										{workspace.i18n.time(visit.end)}
									</time>
								</span>
								<span class="min-w-0">
									<span
										class="block font-medium [overflow-wrap:anywhere] {visit.status === 'cancelled'
											? 'line-through'
											: ''}"
									>
										{handlers.label?.(visit) ?? visit.title}
									</span>
									{#if detail}<span class="text-muted-foreground block text-xs [overflow-wrap:anywhere]">
											{detail}
										</span>{/if}
									{#if mark}<span class="mt-0.5 flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
											<span class="size-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden="true"></span>{mark}
										</span>{/if}
								</span>
							</button>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="text-muted-foreground border-t px-3 py-2.5 text-sm">{workspace.t('ui.ws.spitex.day_free')}</p>
			{/if}
		</section>
	{/each}
</div>

<Sheet.Root
	open={opened !== null}
	onOpenChange={(open) => {
		if (!open) opened = null;
	}}
>
	<Sheet.Content side="bottom" class="max-h-[85dvh] overflow-y-auto pb-[calc(1rem+env(safe-area-inset-bottom))]">
		{#if opened}
			{@const minutes = model.minutesFor(opened.id, model.date)}
			<Sheet.Header>
				<Sheet.Title>{opened.name}</Sheet.Title>
				{#if opened.jobTitle}<Sheet.Description>{opened.jobTitle}</Sheet.Description>{/if}
			</Sheet.Header>
			<div class="grid gap-4 px-4">
				<p class="text-sm tabular-nums">
					{workspace.t('ui.ws.spitex.day_hours', { time: workHours(minutes), target: workHours(dayTargetMinutes) })}
					· {workspace.t('ui.ws.spitex.week_hours', { time: workHours(weekMinutes(opened.id)) })}
				</p>
				<ul class="grid gap-1 text-sm" aria-label={workspace.t('ui.ws.calendar.view_week')}>
					{#each model.week as day (day)}
						{@const dayMinutes = model.minutesFor(opened.id, day)}
						<li class="flex items-center gap-3 {day === model.date ? 'font-semibold' : ''}">
							<span class="w-28 shrink-0">
								{workspace.i18n.format(day, { weekday: 'short', day: 'numeric', month: 'short' })}
							</span>
							<span class="bg-muted h-1.5 flex-1 overflow-hidden rounded-full" aria-hidden="true">
								<span
									class="block h-full rounded-full"
									style:width="{dayLoad(dayMinutes).share * 100}%"
									style:background-color={dayLoad(dayMinutes).over ? 'var(--destructive)' : opened.avatarColor}
								></span>
							</span>
							<span class="w-12 shrink-0 text-end tabular-nums">{workHours(dayMinutes)} h</span>
						</li>
					{/each}
				</ul>
				<Button variant="outline" class="min-h-11 w-full" href={personHref(opened.id)}>
					{workspace.t('ui.ws.person.open', { name: opened.name })}
				</Button>
			</div>
		{/if}
	</Sheet.Content>
</Sheet.Root>
