<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import type { CalendarDate } from '@clinks/domain/records';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { TeamCapacity } from '#lib/features/spitex/capacity.svelte';
	import Segments from '#lib/components/common/Segments.svelte';
	import CapacityPerson from './CapacityPerson.svelte';
	import WorkWindowDialog from './WorkWindowDialog.svelte';

	let {
		weekStart,
		date,
		people,
		editable,
	}: { weekStart: CalendarDate; date: CalendarDate; people: Person[]; editable: boolean } = $props();
	const workspace = useWorkspace();
	const model = untrack(() => new TeamCapacity(workspace, weekStart, date));
	onMount(() => model.connect());
	const data = $derived(model.resource.data);
	const staff = $derived.by(() => {
		if (!data || !('people' in data)) return [];
		const members = new Map(data.people.map((p) => [p.userId, p]));
		return people.flatMap((p) => {
			const plan = members.get(p.id);
			return plan ? [{ ...plan, name: p.name }] : [];
		});
	});
	const formatDay = (d: string) => workspace.i18n.format(d, { weekday: 'long', day: 'numeric', month: 'short' });
</script>

<div class="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-6">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<Segments
			label={workspace.t('ui.ws.capacity.period')}
			options={[
				{ value: 'day', label: workspace.t('ui.ws.calendar.view_day') },
				{ value: 'week', label: workspace.t('ui.ws.calendar.view_week') },
			] as const}
			value={model.day ? 'day' : 'week'}
			onchange={(value) => (model.day = value === 'day' ? date : null)}
		/>
		<p class="text-xs font-medium" aria-live="polite">
			{#if model.day}{formatDay(model.day)}{:else}{workspace.t('ui.ws.capacity.week_dates', {
					from: workspace.i18n.date(weekStart),
					to: workspace.i18n.date(model.dates[6]),
				})}{/if}
		</p>
	</div>
	{#if model.day}
		<div role="group" aria-label={workspace.t('ui.ws.capacity.weekday')} class="grid grid-cols-7 gap-0.5">
			{#each model.dates as d (d)}
				<button
					type="button"
					class="hover:bg-muted aria-pressed:bg-primary/10 aria-pressed:border-primary/60 aria-pressed:text-primary flex min-h-11 flex-col items-center justify-center rounded-md border border-transparent text-xs"
					aria-label={formatDay(d)}
					aria-pressed={model.day === d}
					onclick={() => (model.day = d)}
				>
					<span>{workspace.i18n.format(d, { weekday: 'short' })}</span>
					<span class="text-sm font-medium tabular-nums">{Number(d.slice(-2))}</span>
				</button>
			{/each}
		</div>
	{/if}

	{#if !model.ready || !data || 'error' in data}
		{#if !model.ready || (data && 'error' in data)}
			<div class="space-y-2 text-sm" role="alert">
				<p>{!model.ready ? workspace.t('ui.ws.capacity.offline') : data && 'error' in data ? data.error : ''}</p>
				<Button variant="outline" onclick={() => model.resource.reload()}>{workspace.t('ui.try_again')}</Button>
			</div>
		{:else}
			<p role="status" class="text-muted-foreground text-sm">{workspace.t('ui.loading')}</p>
		{/if}
	{:else if !staff.length}
		<p role="status" class="text-muted-foreground text-sm">{workspace.t('ui.ws.capacity.empty')}</p>
	{:else}
		<div class="space-y-2">
			{#each staff as person (person.userId)}
				<CapacityPerson {person} {model} {editable} zone={data.timeZone} />
			{/each}
		</div>
		<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.capacity.note')} {data.timeZone}</p>
	{/if}
</div>
{#if editable && model.editor}
	<WorkWindowDialog draft={model.editor} />
{/if}
