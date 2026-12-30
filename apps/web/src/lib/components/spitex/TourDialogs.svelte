<script lang="ts">
	import { canPlanNeed } from '@clinks/domain/client-status';
	import { clientStatusOf } from '#lib/features/contacts/contact-roles';
	import { calendarDateIn } from '@clinks/domain/zoned-day';
	import type { TourActions } from '#lib/features/spitex/tour-actions.svelte';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import TourEditor from './TourEditor.svelte';
	import { canChangeVisit } from '#lib/features/spitex/plan-access';
	import { useWorkspace } from '#lib/workspace.svelte';
	import ClientWeek from './ClientWeek.svelte';
	let { actions, staff }: { actions: TourActions; staff: Person[] } = $props();
	const workspace = useWorkspace();
	const model = $derived(actions.model);
	const weekClient = $derived(actions.week && model.clientOf(actions.week.visit));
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
{#if actions.week && weekClient && canChangeVisit(workspace.session)}
	<ClientWeek
		client={weekClient}
		{staff}
		initial={actions.week}
		tools={{ tour: actions, close: () => (actions.week = null) }}
	/>
{/if}
