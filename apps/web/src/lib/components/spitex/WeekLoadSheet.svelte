<script lang="ts">
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import type { PlanningModel } from '#lib/features/spitex/planning.svelte';
	import { overloadMinutes, workHours } from '#lib/features/spitex/load';
	import { isoWeek } from '@clinks/domain/dates';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { onMount } from 'svelte';
	import TargetTimeValue from '#lib/components/time/TargetTimeValue.svelte';
	import { TargetTimes } from '#lib/features/time/target-times.svelte';

	/** The week's planned hours per person and day, with the total, beside the plan. */
	let { open = $bindable(false), model, people }: { open?: boolean; model: PlanningModel; people: Person[] } = $props();
	const workspace = useWorkspace();
	// Everyone's workload beside the plan: the team's managers change it here, others read it.
	const targets = new TargetTimes(workspace);
	onMount(() => targets.resource.connect());
	const total = (person: Person) => model.week.reduce((sum, day) => sum + model.minutesFor(person.id, day), 0);
</script>

<Sheet.Root bind:open>
	<Sheet.Content closeLabel={workspace.t('ui.ws.close')} class="w-full data-[side=right]:sm:max-w-xl">
		<Sheet.Header>
			<Sheet.Title>
				{workspace.t('ui.ws.spitex.week_load_title')} · {workspace.t('ui.ws.spitex.release.week', {
					week: isoWeek(model.date),
				})}
			</Sheet.Title>
			<Sheet.Description>{workspace.t('ui.ws.spitex.week_load')}</Sheet.Description>
		</Sheet.Header>
		<!-- svelte-ignore a11y_no_noninteractive_tabindex (The week can be scrolled even with read-only access.) -->
		<div class="overflow-x-auto px-4" role="region" aria-label={workspace.t('ui.ws.spitex.week_load')} tabindex="0">
			<table class="w-full text-sm tabular-nums">
				<caption class="sr-only">{workspace.t('ui.ws.spitex.week_load')}</caption>
				<thead>
					<tr class="text-muted-foreground border-b text-xs">
						<th scope="col" class="py-2 pe-2 text-left font-medium">{workspace.t('ui.ws.spitex.staff')}</th>
						{#each model.week as day (day)}
							<th
								scope="col"
								class="px-1 py-2 text-center font-medium {day === model.date ? 'bg-muted text-foreground' : ''}"
								aria-current={day === model.date ? 'date' : undefined}
							>
								{workspace.i18n.format(day, { weekday: 'short' })}
							</th>
						{/each}
						<th scope="col" class="py-2 ps-2 text-right font-medium">{workspace.t('ui.ws.spitex.week_total')}</th>
						<th scope="col" class="py-2 ps-3 text-left font-medium">{workspace.t('ui.ws.target.column')}</th>
					</tr>
				</thead>
				<tbody>
					{#each people as person (person.id)}
						{@const target = targets.of(person, model.week[0])}
						<tr class="border-b last:border-0">
							<th scope="row" class="py-2 pe-2 text-left font-normal">
								<span class="flex items-center gap-2">
									<span class="size-2 shrink-0 rounded-full" style:background-color={person.avatarColor}></span>
									<span class="truncate">{person.name}</span>
								</span>
							</th>
							{#each model.week as day (day)}
								{@const minutes = model.minutesFor(person.id, day)}
								<td
									class="px-1 py-2 text-center {day === model.date ? 'bg-muted font-semibold' : ''} {minutes >
									overloadMinutes
										? 'text-destructive font-semibold'
										: minutes === 0
											? 'text-muted-foreground'
											: ''}"
								>
									{minutes ? workHours(minutes) : '–'}
								</td>
							{/each}
							<td class="py-2 ps-2 text-right font-semibold">{workHours(total(person))}</td>
							<td class="py-2 ps-3 text-xs whitespace-nowrap">
								<TargetTimeValue
									{target}
									access={targets.access(target, 'all')}
									onsave={(minutes, from) => targets.save(target, minutes, from)}
								/>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
			<p class="text-muted-foreground mt-3 text-xs">{workspace.t('ui.ws.spitex.week_load_hint')}</p>
		</div>
	</Sheet.Content>
</Sheet.Root>
