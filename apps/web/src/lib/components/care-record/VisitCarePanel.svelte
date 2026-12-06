<script lang="ts">
	import { onMount } from 'svelte';
	import type { AppointmentId, PartyId } from '@clinks/domain/ids';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import { CareRecord } from '#lib/features/care/care-record.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import MedicationCard from './MedicationCard.svelte';
	import VitalSignsForm from './VitalSignsForm.svelte';
	import WoundsCard from './WoundsCard.svelte';

	/** On a visit: vital signs first, then today's medication plan and the wounds with a new dressing. */
	let { visit }: { visit: { id: AppointmentId; partyId: PartyId } } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	// The sheet re-creates the panel per visit.
	// svelte-ignore state_referenced_locally
	const model = new CareRecord(workspace, visit.partyId);
	onMount(() => model.resource.connect());
</script>

<AsyncView resource={model.resource} skeleton="list">
	<div class="grid content-start gap-6">
		<section aria-labelledby="{uid}-vitals">
			<h3 id="{uid}-vitals" class="text-muted-foreground mb-3 text-xs font-medium tracking-wider uppercase">
				{workspace.t('ui.ws.record.vitals')}
			</h3>
			<VitalSignsForm
				warn={(values) => model.warnings(values)}
				onsave={(values, note) => model.addVital(values, note, visit.id)}
			/>
		</section>
		<MedicationCard {model} />
		<WoundsCard {model} appointmentId={visit.id} />
	</div>
</AsyncView>
