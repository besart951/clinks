<script lang="ts">
	import type { Vacations } from '#lib/features/time/vacations.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	let { plan }: { plan: Vacations } = $props();
	const workspace = useWorkspace();
	const label = (key: Parameters<Vacations['label']>[0]) => plan.label(key);
</script>

<div class="flex flex-wrap gap-4 text-xs">
	<span><span class="me-1 inline-block size-2.5 rounded-sm bg-emerald-500"></span>{label('approved')}</span>
	<span><span class="me-1 inline-block size-2.5 rounded-sm bg-amber-500"></span>{label('pending')}</span>
	<span>½ · {label('half')}</span>
</div>
<!-- svelte-ignore a11y_no_noninteractive_tabindex (The table scrolls independently by keyboard.) -->
<div
	class="mobile-panel relative max-h-[62vh] min-w-0 overflow-auto rounded-xl border"
	role="region"
	tabindex="0"
	aria-label={label('plan')}
>
	<table class="w-full border-separate border-spacing-0 text-center text-xs tabular-nums">
		<thead class="bg-muted sticky top-0 z-10">
			<tr>
				<th scope="col" class="bg-muted sticky start-0 p-3 text-start">{label('person')}</th>
				{#each plan.calendar as day (day.date)}
					<th
						scope="col"
						class={[
							'min-w-8 py-2 font-medium',
							day.date === plan.today && 'text-primary font-bold',
							day.weekend && 'bg-foreground/5',
						]}
					>
						<span class="sr-only">{workspace.i18n.date(day.date)}</span>
						<span aria-hidden="true">
							{workspace.i18n.format(day.date, plan.view === 'month' ? { weekday: 'short' } : { month: 'short' })}<br
							/>{Number(day.date.slice(-2))}
						</span>
					</th>
				{/each}
			</tr>
			<tr>
				<th scope="row" class="bg-muted sticky start-0 px-3 pb-2 text-start">{label('absent')}</th>
				{#each plan.calendar as day (day.date)}<td class={['pb-2', day.count > 1 && 'text-primary font-bold']}>
						{day.count || '·'}
					</td>{/each}
			</tr>
		</thead>
		<tbody>
			{#each plan.rows as row (row.id)}
				{@const holidays = plan.model.holidaysOf(row.id, plan.year)}
				<tr>
					<th scope="row" class="bg-background sticky start-0 w-40 min-w-28 border-t p-3 text-start">
						<button class="text-primary text-start wrap-anywhere hover:underline" onclick={() => plan.open(row.id)}>
							{row.name}
						</button>
					</th>
					{#each plan.calendar as day (day.date)}
						{@const mark = row.dates.get(day.date)}
						{@const holiday = holidays.get(day.date)}
						<td class={['border-t py-2', (day.weekend || holiday) && 'bg-muted/70']}>
							{#if mark}
								<span class={['block py-1.5 font-semibold', mark.pending ? 'bg-amber-500/25' : 'bg-emerald-500/25']}>
									<span aria-hidden="true">{mark.part === 'full' ? (mark.pending ? '○' : '✓') : '½'}</span><span
										class="sr-only"
									>
										{label(mark.pending ? 'pending' : 'approved')} · {label(mark.part)}
									</span>
								</span>
							{:else if holiday}<span class="sr-only">{holiday}</span>–{/if}
						</td>
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>
</div>
