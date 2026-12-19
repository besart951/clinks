<script lang="ts">
	import VisitBillingReview from '#lib/components/finance/VisitBillingReview.svelte';
	import Forbidden from '#lib/components/common/Forbidden.svelte';
	import { canReviewVisits } from '#lib/features/finance/unbilled-visits';
	import { page } from '$app/state';
	import InvoiceEditorPage from '#lib/components/finance/InvoiceEditorPage.svelte';
	import type { AppointmentId, PartyId } from '@clinks/domain/ids';
	import { routeQuery } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const query = routeQuery(page.url);
	const partyId = query.get('contact') as PartyId | null;
	let visits = $state<AppointmentId[]>([]);
</script>

<svelte:head><title>{workspace.t('ui.ws.command.new_invoice')} · CLinks</title></svelte:head>
{#if query.has('visits') && (!partyId || !canReviewVisits(workspace.session))}
	<Forbidden />
{:else if query.has('visits') && partyId && !visits.length}
	<VisitBillingReview
		{partyId}
		month={query.get('month')}
		accept={(ids) => {
			visits = ids;
		}}
	/>
{:else}
	<InvoiceEditorPage {visits} {partyId} appointmentId={query.get('appointment') as AppointmentId | null} />
{/if}
