<script lang="ts">
	import Pencil from '@lucide/svelte/icons/pencil';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import { Button } from '@clinks/ui/components/ui/button';
	import type { Appointment } from '@clinks/domain/appointments';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import type { GridSelection } from '#lib/features/calendar/time-grid.svelte';
	import type { PlanningModel } from '#lib/features/spitex/planning.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import OpenVisit from './OpenVisit.svelte';
	import ClientWeek from './ClientWeek.svelte';
	let {
		model,
		selection,
		staff,
		actions,
	}: {
		model: PlanningModel;
		selection: GridSelection;
		staff: Person[];
		actions: Record<'edit' | 'reserve' | 'suggest', (v: Appointment) => void>;
	} = $props();
	const workspace = useWorkspace();
	const editable = $derived(workspace.session.can('spitex.write') && workspace.session.can('calendar.write'));
	let current = $state.raw<{ visit: Appointment; repeat: boolean } | null>(null);
	const groups = $derived.by(() => {
		const byClient = new Map<string, Appointment[]>();
		for (const row of model.day.toSorted((a, b) => a.start.localeCompare(b.start))) {
			const key = row.partyId ?? row.id;
			const rows = byClient.get(key) ?? [];
			rows.push(row);
			byClient.set(key, rows);
		}
		return [...byClient]
			.map(([key, rows]) => ({ key, rows, open: rows.filter((row) => !row.assigneeId) }))
			.sort((a, b) => Number(!!b.open.length) - Number(!!a.open.length));
	});
</script>

<ul class="space-y-2">
	{#if !model.open.length}<li class="text-muted-foreground flex items-center gap-2 text-sm">
			<CircleCheck class="text-success size-4" />{workspace.t('ui.ws.spitex.none_open')}
		</li>{/if}
	{#each groups as group (group.key)}
		{@const first = group.open[0] ?? group.rows[0]}
		{@const client = model.clientOf(first)}
		{@const name = client?.name || workspace.t('ui.ws.spitex.no_linked_client')}
		{@const done = group.open.length === 0}
		<li
			class="min-w-0 rounded-lg px-2 text-sm {done ? 'bg-muted/40' : 'bg-background border border-dashed'}"
			data-client-visits
		>
			<div class="flex items-center gap-1 py-1.5">
				{#if done}<CircleCheck aria-hidden="true" class="text-success size-4 shrink-0" />{/if}
				<span class="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">{name}</span>
				<span class="text-muted-foreground text-xs tabular-nums" role="status">
					{workspace.t('ui.ws.weekplan.count', {
						assigned: group.rows.length - group.open.length,
						total: group.rows.length,
					})}
				</span>
				{#if editable && client}
					<Button
						size="icon-sm"
						variant="ghost"
						class="shrink-0 pointer-coarse:size-11"
						title={workspace.t('ui.ws.weekplan.edit', { name })}
						aria-label={workspace.t('ui.ws.weekplan.edit', { name })}
						onclick={() => (current = { visit: first, repeat: false })}
					>
						<Pencil class="size-3.5" />
					</Button>
				{/if}
			</div>
			{#if !done}
				{#each group.rows as visit (visit.id)}
					{#if !visit.assigneeId}
						<OpenVisit
							{visit}
							{model}
							{selection}
							tools={{ staff, ...actions, repeat: (v) => (current = { visit: v, repeat: true }) }}
						/>
					{:else}
						<p class="text-muted-foreground flex items-center gap-1 border-t py-2 text-xs">
							<CircleCheck class="text-success size-3 shrink-0" />{workspace.i18n.time(visit.start)} · {staff.find(
								(p) => p.id === visit.assigneeId,
							)?.name ?? visit.title}
						</p>
					{/if}
				{/each}
			{/if}
		</li>
	{/each}
</ul>
{#if current && editable}
	{@const client = model.clientOf(current.visit)}
	{#if client}
		<ClientWeek {client} {staff} initial={current} actions={{ edit: actions.edit, close: () => (current = null) }} />
	{/if}
{/if}
