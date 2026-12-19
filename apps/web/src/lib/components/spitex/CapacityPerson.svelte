<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import CalendarClock from '@lucide/svelte/icons/calendar-clock';
	import { Button } from '@clinks/ui/components/ui/button';
	import { capacityTotals, type PersonCapacity, type Slot } from '@clinks/domain/spitex-capacity';
	import type { TeamCapacity } from '#lib/features/spitex/capacity.svelte';
	import { workHours } from '#lib/features/spitex/load';
	import { useWorkspace } from '#lib/workspace.svelte';
	let {
		person,
		model,
		editable,
		zone,
	}: { person: PersonCapacity & { name: string }; model: TeamCapacity; editable: boolean; zone: string } = $props();
	const workspace = useWorkspace();
	const id = $props.id();
	let open = $state(false);
	const days = $derived(person.days.filter((d) => !model.day || d.date === model.day));
	const summary = $derived(capacityTotals(days));
	const hour = $derived(
		new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
	);
	const span = (slot: Slot) => hour.format(slot.start) + '–' + hour.format(slot.end);
	const over = $derived(summary.remaining !== null && summary.remaining < 0);
</script>

<div class="bg-card rounded-[var(--detail-radius)] border">
	<button
		type="button"
		aria-expanded={open}
		aria-controls={id}
		onclick={() => (open = !open)}
		class="hover:bg-muted/50 block w-full cursor-pointer space-y-2 rounded-[var(--detail-radius)] p-3 text-left"
	>
		<span class="flex items-start justify-between gap-2">
			<span class="font-medium wrap-anywhere">{person.name}</span>
			<ChevronDown aria-hidden="true" class="text-muted-foreground mt-0.5 size-4 shrink-0 {open ? 'rotate-180' : ''}" />
		</span>
		<span class="grid grid-cols-3 gap-1 text-sm tabular-nums">
			{#each [[workspace.t('ui.ws.time.target'), summary.target], [workspace.t('ui.ws.capacity.planned'), summary.planned], [workspace.t('ui.ws.capacity.rest'), summary.remaining]] as pair, index (index)}
				<span class={index ? 'text-right' : ''}>
					<span class="block text-muted-foreground text-xs">{pair[0]}</span>
					<span class={index === 2 && over ? 'text-destructive font-semibold' : 'font-medium'}>
						{typeof pair[1] === 'number' ? workHours(pair[1]) : '–'}
					</span>
				</span>
			{/each}
		</span>
		{#if summary.overlap || over || summary.target === null}
			<span class="flex flex-wrap gap-x-3 gap-y-1 text-xs font-medium">
				{#if summary.overlap}<span class="text-destructive">{workspace.t('ui.ws.capacity.overlap')}</span>{/if}
				{#if over}<span class="text-destructive">{workspace.t('ui.ws.capacity.over')}</span>{/if}
				{#if summary.target === null}<span class="text-muted-foreground">
						{workspace.t('ui.ws.capacity.no_target')}
					</span>{/if}
			</span>
		{/if}
		{#if model.day}
			{@render available(days[0])}
		{/if}
	</button>
	<div {id} hidden={!open} class="border-t px-3 text-xs">
		{#if editable}
			<div class="flex justify-end py-2">
				<Button
					size="sm"
					variant="outline"
					class="pointer-coarse:min-h-11"
					aria-label={workspace.t('ui.ws.capacity.edit', { name: person.name })}
					onclick={() => model.edit(person, person.name)}
				>
					<CalendarClock class="size-4" aria-hidden="true" />{workspace.t('ui.ws.capacity.windows')}
				</Button>
			</div>
		{/if}
		{#each days as day (day.date)}
			<div class="space-y-1 py-2 not-first:border-t">
				{#if !model.day}
					<div class="flex flex-wrap items-baseline justify-between gap-1">
						<span class="font-medium">
							{workspace.i18n.format(day.date, { weekday: 'short', day: 'numeric', month: 'short' })}
						</span>
						<span class="tabular-nums">
							{workspace.t('ui.ws.capacity.planned')}
							{workHours(day.planned)} · {workspace.t('ui.ws.time.target')}
							{day.target === null ? '–' : workHours(day.target)}
						</span>
					</div>
					{@render available(day)}
				{/if}
				<div class="flex flex-wrap gap-x-2 gap-y-1 tabular-nums">
					<span class="text-muted-foreground">{workspace.t('ui.ws.capacity.busy')}</span>
					{#each day.busy as slot (slot)}<span>{span(slot)}</span>{:else}–{/each}
					{#if day.overlap}<span class="text-destructive">{workspace.t('ui.ws.capacity.overlap')}</span>{/if}
				</div>
			</div>
		{/each}
	</div>
</div>

{#snippet available(day: PersonCapacity['days'][number])}
	<span class="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs tabular-nums">
		{#if day.free.length}
			<span class="text-muted-foreground">{workspace.t('ui.ws.capacity.free')}</span>
			{#each day.free as slot (slot)}<span class="font-medium">{span(slot)}</span>{/each}
		{:else}
			<span class="text-muted-foreground">
				{workspace.t(
					day.absence === 'full'
						? 'ui.ws.capacity.unavailable'
						: day.absence === 'half'
							? 'ui.ws.capacity.half'
							: !day.confirmed
								? 'ui.ws.capacity.unknown'
								: 'ui.ws.capacity.none',
				)}
			</span>
		{/if}
	</span>
{/snippet}
