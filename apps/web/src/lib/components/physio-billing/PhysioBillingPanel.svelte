<script lang="ts">
	import { onMount } from 'svelte';
	import FileCode from '@lucide/svelte/icons/file-code';
	import FileDown from '@lucide/svelte/icons/file-down';
	import { blocksIssuing, sessionCount } from '@clinks/domain/physio-billing';
	import type { Invoice } from '@clinks/domain/invoices';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Card from '@clinks/ui/components/ui/card';
	import { Resource } from '#lib/state/resource.svelte';
	import {
		billingTables,
		loadBillingSources,
		PhysioBilling,
		treatmentReasonLabels,
	} from '#lib/features/finance/physio-billing.svelte';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';
	import PhysioCheckCard from './PhysioCheckCard.svelte';
	import PhysioSteps from './PhysioSteps.svelte';

	/**
	 * A tariff invoice beside its document: the case, the check, the steps to send it, the XML and the
	 * Rückforderungsbeleg, and the catalog it was priced with.
	 */
	let { invoice, sent }: { invoice: Invoice; sent: boolean } = $props();
	const workspace = useWorkspace();
	const resource = new Resource(workspace.db, billingTables, () => loadBillingSources(workspace));
	const physio = new PhysioBilling(workspace, () => resource.data);
	const data = $derived(physio.data(invoice));
	const issues = $derived(physio.issues(data));
	const prescription = $derived(
		physio.prescriptionsOf(invoice.partyId).find((row) => row.id === invoice.physioCase?.prescriptionId),
	);
	const pointValue = $derived(physio.pointValue(invoice.issueDate));
	const billingLabels = {
		tiers_garant: 'ui.ws.reclaim.tiers_garant',
		tiers_payant: 'ui.ws.reclaim.tiers_payant',
	} as const;
	/** The case at a glance; the sessions count this invoice with those billed before on the prescription. */
	const facts = $derived.by(() => {
		const physioCase = invoice.physioCase;
		if (!physioCase) return [];
		return [
			{ label: workspace.t('ui.ws.reclaim.billing_mode'), value: workspace.t(billingLabels[physioCase.billingMode]) },
			{ label: workspace.t('ui.ws.reclaim.law'), value: physioCase.law },
			{ label: workspace.t('ui.ws.reclaim.reason'), value: workspace.t(treatmentReasonLabels[physioCase.reason]) },
			{
				label: workspace.t('ui.ws.physio_billing.prescription'),
				value: prescription ? `${workspace.i18n.date(prescription.issuedOn)} · ${prescription.doctor}` : '–',
			},
			{
				label: workspace.t('ui.ws.physio_billing.sessions'),
				value: workspace.t('ui.ws.physio_billing.sessions_value', {
					before: (data?.sessionsBefore ?? 0) + sessionCount(invoice.lines),
					total: prescription?.sessionsPrescribed ?? 9,
				}),
			},
			{ label: workspace.t('ui.ws.reclaim.diagnosis'), value: physioCase.diagnosis || '–' },
		];
	});
	let busy = $state(false);
	onMount(() => resource.connect());

	async function download(kind: 'xml' | 'reclaim') {
		if (!data) return;
		busy = true;
		await workspace.run(() => (kind === 'xml' ? physio.downloadXml(data) : physio.downloadReclaim(data, invoice)));
		busy = false;
	}
</script>

{#if invoice.physioCase}
	<Card.Root>
		<Card.Header><Card.Title>{workspace.t('ui.ws.physio_billing.title')}</Card.Title></Card.Header>
		<Card.Content class="grid gap-4">
			<dl class="space-y-2 text-sm">
				{#each facts as fact (fact.label)}
					<div class="flex justify-between gap-3">
						<dt class="text-muted-foreground shrink-0">{fact.label}</dt>
						<dd class="min-w-0 text-right">{fact.value}</dd>
					</div>
				{/each}
			</dl>
			<PhysioCheckCard check={{ issues, patientPath: href(`/physio/${invoice.partyId}`) }} />
			<PhysioSteps
				steps={{
					checked: !blocksIssuing(issues),
					issued: invoice.status !== 'draft',
					sent,
					payant: invoice.physioCase.billingMode === 'tiers_payant',
				}}
			/>
			<div class="flex flex-wrap gap-2">
				<Button variant="outline" size="sm" disabled={busy || !data} onclick={() => download('reclaim')}>
					<FileDown class="size-4" />{workspace.t('ui.ws.physio_billing.download_reclaim')}
				</Button>
				<Button variant="outline" size="sm" disabled={busy || !data} onclick={() => download('xml')}>
					<FileCode class="size-4" />{workspace.t('ui.ws.physio_billing.download_xml')}
				</Button>
			</div>
			<p class="text-muted-foreground text-xs">
				{physio.settings?.canton && pointValue
					? workspace.t('ui.ws.physio_billing.catalog_info', {
							canton: physio.settings.canton,
							value: (pointValue / 1000).toFixed(2),
							gln: physio.settings.gln || '–',
						})
					: workspace.t('ui.ws.physio_billing.catalog_missing')}
				<a class="text-primary ms-1 underline underline-offset-2" href={href('/settings/tariffs')}>
					{workspace.t('ui.ws.physio_billing.catalog_link')}
				</a>
			</p>
		</Card.Content>
	</Card.Root>
{/if}
