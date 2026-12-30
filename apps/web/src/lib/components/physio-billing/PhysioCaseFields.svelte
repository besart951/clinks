<script lang="ts">
	import ClipboardList from '@lucide/svelte/icons/clipboard-list';
	import { billingModes } from '@clinks/domain/party-facets';
	import { isPhysioLaw, isTreatmentReason, physioLaws, treatmentReasons } from '@clinks/domain/physio-tariff';
	import type { PrescriptionId } from '@clinks/domain/ids';
	import type { PhysioCase } from '@clinks/domain/invoices';
	import type { Prescription } from '@clinks/domain/physio';
	import { Input } from '@clinks/ui/components/ui/input';
	import Choice from '#lib/components/common/Choice.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import ToggleChoice from '#lib/components/common/ToggleChoice.svelte';
	import { physioLawLabels, treatmentReasonLabels } from '#lib/features/finance/billing-labels';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** The case data of a tariff invoice: billing mode, law, reason, prescription, referrer, diagnosis and sex. */
	let { physioCase = $bindable(), prescriptions }: { physioCase: PhysioCase; prescriptions: Prescription[] } = $props();
	const workspace = useWorkspace();
	// Long prescription labels must fit inside the card, including the searchable version of Choice.
	const choice =
		'w-full min-w-0 min-h-8 text-start data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none [&>span]:whitespace-normal [&>span]:wrap-anywhere [&>span]:text-balance';
	const billingLabels = {
		tiers_garant: 'ui.ws.reclaim.tiers_garant',
		tiers_payant: 'ui.ws.reclaim.tiers_payant',
	} as const;

	function prescription(value: string) {
		const chosen = prescriptions.find((row) => row.id === value);
		physioCase.prescriptionId = (chosen?.id ?? null) as PrescriptionId | null;
		if (chosen && !physioCase.diagnosis) physioCase.diagnosis = chosen.diagnosis;
	}
</script>

<section
	id="physio-case"
	class="bg-card grid min-w-0 grid-cols-1 scroll-mt-20 gap-3 rounded-[var(--detail-radius)] border p-3 md:p-4"
	aria-labelledby="physio-case-title"
>
	<h2
		id="physio-case-title"
		class="flex items-center gap-2 text-sm font-semibold md:text-muted-foreground md:text-xs md:uppercase md:tracking-wider"
	>
		<ClipboardList class="size-4 shrink-0 md:hidden" aria-hidden="true" />{workspace.t('ui.ws.physio_billing.case')}
	</h2>
	<ToggleChoice
		choice={{
			id: 'physio-mode',
			label: workspace.t('ui.ws.reclaim.billing_mode'),
			look: 'segmented',
			options: billingModes.map((value) => ({ value, label: workspace.t(billingLabels[value]) })),
		}}
		value={physioCase.billingMode}
		onchange={(value) => (physioCase.billingMode = value === 'tiers_payant' ? 'tiers_payant' : 'tiers_garant')}
	/>
	{#if physioCase.billingMode === 'tiers_payant'}
		<p
			class="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200"
		>
			{workspace.t('ui.ws.physio_billing.payant_hint')}
		</p>
	{/if}
	<div class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-3">
		<FormField id="physio-law" label={workspace.t('ui.ws.reclaim.law')}>
			<Choice
				field={{ class: choice, id: 'physio-law' }}
				value={physioCase.law}
				options={physioLaws.map((value) => ({ value, label: workspace.t(physioLawLabels[value]) }))}
				onchange={(value) => isPhysioLaw(value) && (physioCase.law = value)}
			/>
		</FormField>
		<FormField id="physio-reason" label={workspace.t('ui.ws.reclaim.reason')}>
			<Choice
				field={{ class: choice, id: 'physio-reason' }}
				value={physioCase.reason}
				options={treatmentReasons.map((value) => ({ value, label: workspace.t(treatmentReasonLabels[value]) }))}
				onchange={(value) => isTreatmentReason(value) && (physioCase.reason = value)}
			/>
		</FormField>
	</div>
	<div id="physio-prescription" class="scroll-mt-20">
		<FormField id="physio-prescription-choice" label={workspace.t('ui.ws.physio_billing.prescription')}>
			<Choice
				field={{ class: choice, id: 'physio-prescription-choice' }}
				value={physioCase.prescriptionId ?? ''}
				options={[
					{ value: '', label: workspace.t('ui.ws.physio_billing.prescription_none') },
					...prescriptions.map((row) => ({
						value: row.id,
						label: workspace.t('ui.ws.physio_billing.prescription_option', {
							date: workspace.i18n.date(row.issuedOn),
							doctor: row.doctor,
							sessions: row.sessionsPrescribed,
						}),
					})),
				]}
				onchange={prescription}
			/>
		</FormField>
	</div>
	<FormField id="physio-referrer" label={workspace.t('ui.ws.physio_billing.referrer_gln')}>
		<Input id="physio-referrer" inputmode="numeric" class="bg-field" bind:value={physioCase.referrerGln} />
	</FormField>
	<FormField id="physio-diagnosis" label={workspace.t('ui.ws.reclaim.diagnosis')}>
		<Input id="physio-diagnosis" class="bg-field" bind:value={physioCase.diagnosis} />
	</FormField>
	<ToggleChoice
		choice={{
			id: 'physio-sex',
			label: workspace.t('ui.ws.physio_billing.sex'),
			look: 'segmented',
			options: [
				{ value: 'female', label: workspace.t('ui.ws.physio_billing.sex_female') },
				{ value: 'male', label: workspace.t('ui.ws.physio_billing.sex_male') },
			],
		}}
		value={physioCase.sex ?? ''}
		onchange={(value) => (physioCase.sex = value === 'male' ? 'male' : 'female')}
	/>
</section>
