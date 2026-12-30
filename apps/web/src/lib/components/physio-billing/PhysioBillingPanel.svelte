<script lang="ts">
	import { PhysioInvoiceReview } from '#lib/features/finance/physio-review.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import { onMount } from 'svelte';
	import FileCode from '@lucide/svelte/icons/file-code';
	import FileDown from '@lucide/svelte/icons/file-down';
	import type { Invoice } from '@clinks/domain/invoices';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Card from '@clinks/ui/components/ui/card';
	import { treatmentReasonLabels } from '#lib/features/finance/billing-labels';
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
	const model = new PhysioInvoiceReview(workspace);
	const review = $derived(model.review(invoice));
	const billingLabels = {
		tiers_garant: 'ui.ws.reclaim.tiers_garant',
		tiers_payant: 'ui.ws.reclaim.tiers_payant',
	} as const;
	/** The case at a glance; the sessions count this invoice with those billed before on the prescription. */
	const facts = $derived.by(() => {
		const physioCase = invoice.physioCase;
		if (!physioCase || !review) return [];
		const { prescription } = review;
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
					before: review.sessions,
					total: prescription?.sessionsPrescribed ?? 9,
				}),
			},
			{ label: workspace.t('ui.ws.reclaim.diagnosis'), value: physioCase.diagnosis || '–' },
		];
	});
	onMount(() => model.resource.connect());
</script>

{#if invoice.physioCase}
	<Card.Root>
		<Card.Header><Card.Title>{workspace.t('ui.ws.physio_billing.title')}</Card.Title></Card.Header>
		<Card.Content class="grid gap-4">
			<AsyncView resource={model.resource} skeleton="detail">
				{#if review}
					<dl class="space-y-2 text-sm">
						{#each facts as fact (fact.label)}
							<div class="flex justify-between gap-3">
								<dt class="text-muted-foreground shrink-0">{fact.label}</dt>
								<dd class="min-w-0 text-right">{fact.value}</dd>
							</div>
						{/each}
					</dl>
					<PhysioCheckCard check={{ issues: review.issues, patientPath: href(`/physio/${invoice.partyId}`) }} />
					<PhysioSteps
						steps={{
							checked: review.checked,
							issued: invoice.status !== 'draft',
							sent,
							payant: review.payant,
						}}
					/>
					<div class="flex flex-wrap gap-2">
						<Button
							variant="outline"
							size="sm"
							disabled={model.busy}
							onclick={() => model.download('reclaim', invoice)}
						>
							<FileDown class="size-4" />{workspace.t('ui.ws.physio_billing.download_reclaim')}
						</Button>
						<Button variant="outline" size="sm" disabled={model.busy} onclick={() => model.download('xml', invoice)}>
							<FileCode class="size-4" />{workspace.t('ui.ws.physio_billing.download_xml')}
						</Button>
					</div>
					<p class="text-muted-foreground text-xs">
						{review.settings?.canton && review.pointValue
							? workspace.t('ui.ws.physio_billing.catalog_info', {
									canton: review.settings.canton,
									value: (review.pointValue / 1000).toFixed(2),
									gln: review.settings.gln || '–',
								})
							: workspace.t('ui.ws.physio_billing.catalog_missing')}
						<a class="text-primary ms-1 underline underline-offset-2" href={href('/settings/tariffs')}>
							{workspace.t('ui.ws.physio_billing.catalog_link')}
						</a>
					</p>
				{/if}
			</AsyncView>
		</Card.Content>
	</Card.Root>
{/if}
