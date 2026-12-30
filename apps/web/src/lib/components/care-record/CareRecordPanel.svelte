<script lang="ts">
	import { onMount } from 'svelte';
	import FileDown from '@lucide/svelte/icons/file-down';
	import type { PartyId } from '@clinks/domain/ids';
	import { Button } from '@clinks/ui/components/ui/button';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import { downloadCareReport } from '#lib/features/care/care-report';
	import { CareRecord } from '#lib/features/care/care-record.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import GoalsCard from './GoalsCard.svelte';
	import MedicationCard from './MedicationCard.svelte';
	import TimelineCard from './TimelineCard.svelte';
	import VitalsCard from './VitalsCard.svelte';
	import WoundsCard from './WoundsCard.svelte';

	/** Klientenakte › Pflege: care plan, medication and wounds beside vital signs and the history. */
	let { client }: { client: { id: PartyId; name: string } } = $props();
	const workspace = useWorkspace();
	// The page re-creates the panel per client.
	// svelte-ignore state_referenced_locally
	const model = new CareRecord(workspace, client.id);
	let busy = $state(false);
	onMount(() => model.connect());

	async function report() {
		if (busy) return;
		busy = true;
		await workspace.run(() => downloadCareReport(workspace, model, client.name));
		busy = false;
	}
</script>

<AsyncView resource={model.resource} skeleton="detail">
	<div class="@container grid min-w-0 gap-3">
		<div class="flex justify-end">
			<Button variant="outline" size="sm" disabled={busy} onclick={report}>
				<FileDown class="size-4" />{workspace.t('ui.ws.record.report')}
			</Button>
		</div>
		<div class="grid items-start gap-3 @min-[58rem]:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
			<div class="grid min-w-0 gap-3">
				<MedicationCard {model} />
				<GoalsCard {model} />
				<WoundsCard {model} />
			</div>
			<div class="grid min-w-0 gap-3">
				<VitalsCard {model} />
				<TimelineCard {model} />
			</div>
		</div>
	</div>
</AsyncView>
