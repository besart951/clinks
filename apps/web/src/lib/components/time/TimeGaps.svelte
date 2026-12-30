<script lang="ts">
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Count from '@clinks/ui/kit/Count.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import { formatMinutes } from '#lib/features/time/time-format';
	import { type TimeGapRow } from '#lib/features/time/time-data';
	import { type TimeTracking } from '#lib/features/time/time-tracking.svelte';
	import { workWeekStatusLabels } from '#lib/features/time/labels';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		model,
		team = false,
		onpick,
	}: { model: TimeTracking; team?: boolean; onpick: (gap: TimeGapRow) => void } = $props();
	const workspace = useWorkspace();
	let person = $state('');
	const gaps = $derived(model.gaps(team));
	const people = $derived(new Map(gaps.map((gap) => [gap.userId, gap.name])));
	const filter = $derived(gaps.some((gap) => gap.userId === person) ? person : '');
	const rows = $derived(filter ? gaps.filter((gap) => gap.userId === filter) : gaps);

	function hint(gap: TimeGapRow) {
		if (gap.kind === 'missing') return workspace.t('ui.ws.time.gap_missing', { time: formatMinutes(gap.minutes) });
		return workspace.t(gap.kind === 'work' ? 'ui.ws.time.gap_work' : 'ui.ws.time.gap_break');
	}
</script>

{#if gaps.length}
	<details class="bg-card min-w-0 rounded-xl border px-3 text-sm">
		<summary
			class="cursor-pointer rounded-md py-3 font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
		>
			{workspace.t('ui.ws.time.gap_title')}
			<Count value={rows.length} tone="warning" />
		</summary>
		{#if team && people.size > 1}
			<div class="mb-2 max-w-xs">
				<Choice
					field={{ label: workspace.t('ui.ws.time.gap_person') }}
					value={filter}
					options={[
						{ value: '', label: workspace.t('ui.ws.time.gap_all') },
						...Array.from(people, ([value, label]) => ({ value, label })),
					]}
					onchange={(value) => (person = value)}
				/>
			</div>
		{/if}
		<ul class="divide-y border-t">
			{#each rows as row (row.userId + row.date)}
				<li>
					<button
						type="button"
						class="hover:bg-muted flex min-h-12 w-full items-center gap-2 rounded-md py-2 text-start focus-visible:outline-2 focus-visible:outline-ring"
						onclick={() => onpick(row)}
					>
						<span class="min-w-0 flex-1 [overflow-wrap:anywhere]">
							<span class="block font-medium">
								{team ? row.name + ' · ' : ''}{workspace.i18n.format(row.date, {
									weekday: 'short',
									day: 'numeric',
									month: 'short',
								})}
							</span>
							<span class="text-muted-foreground block text-xs">
								{hint(row)}{row.status ? ' · ' + workspace.t(workWeekStatusLabels[row.status]) : ''}
							</span>
						</span>
						<ChevronRight class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
					</button>
				</li>
			{/each}
		</ul>
	</details>
{/if}
