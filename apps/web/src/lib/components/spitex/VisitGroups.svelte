<script lang="ts">
	import type { PartyView } from '#lib/data/parties';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import type { Appointment } from '@clinks/domain/appointments';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import type { TourActions } from '#lib/features/spitex/tour-actions.svelte';
	import type { PlanningModel } from '#lib/features/spitex/planning.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import OpenVisit from './OpenVisit.svelte';
	import ClientWeek from './ClientWeek.svelte';
	let {
		model,
		tour,
		staff,
		actions,
	}: {
		model: PlanningModel;
		tour: TourActions;
		staff: Person[];
		actions: Record<'edit' | 'reserve' | 'suggest', (v: Appointment) => void> & {
			showGrid: boolean;
			editClient: (client: PartyView) => void;
		};
	} = $props();
	const workspace = useWorkspace();
	const editable = $derived(workspace.session.can('spitex.write') && workspace.session.can('calendar.write'));
	let current = $state.raw<{ visit: Appointment; repeat: boolean } | null>(null);
</script>

<ul class="space-y-2">
	{#if !model.open.length}<li class="text-muted-foreground flex items-center gap-2 text-sm">
			<CircleCheck class="text-success size-4" />{workspace.t('ui.ws.spitex.none_open')}
		</li>{/if}
	{#each model.groups as [key, visits] (key)}
		<OpenVisit
			{visits}
			{model}
			showGrid={actions.showGrid}
			tools={{
				actions: tour,
				staff,
				editClient: actions.editClient,
				reserve: actions.reserve,
				suggest: actions.suggest,
				week: (visit, repeat) => (current = { visit, repeat }),
			}}
		/>
	{/each}
</ul>
{#if current && editable}
	{@const client = model.clientOf(current.visit)}
	{#if client}
		<ClientWeek {client} {staff} initial={current} actions={{ edit: actions.edit, close: () => (current = null) }} />
	{/if}
{/if}
