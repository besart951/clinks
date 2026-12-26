<script lang="ts">
	import { canPlanNeed } from '@clinks/domain/client-status';
	import { clientStatusOf } from '#lib/features/contacts/contact-roles';
	import { calendarDateIn } from '@clinks/domain/spitex-release';
	import type { TourActions } from '#lib/features/spitex/tour-actions.svelte';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import TourEditor from './TourEditor.svelte';
	import TourAssignment from './TourAssignment.svelte';
	let { actions, staff }: { actions: TourActions; staff: Person[] } = $props();
	const model = $derived(actions.model);
	const client = $derived(actions.editing && model.clientOf(actions.editing[0]));
	const partyId = $derived(actions.editing?.[0]?.partyId);
</script>

{#if actions.editing && partyId}
	<TourEditor
		{partyId}
		from={model.date}
		source={{
			staff,
			canRepeat: !!client && canPlanNeed(clientStatusOf(client)),
			today: calendarDateIn(new Date().toISOString(), actions.zone),
			visits:
				model.resource.data?.visits.filter((v) => v.partyId === partyId && v.status !== 'cancelled') ?? actions.editing,
			needs: model.resource.data?.needs.filter((n) => n.partyId === partyId) ?? [],
			name: client?.name,
			reload: () => model.resource.reload(true),
		}}
		close={() => (actions.editing = null)}
	/>
{/if}
{#if actions.assignment}
	<TourAssignment {actions} {staff} initial={actions.assignment} />
{/if}
