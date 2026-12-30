<script lang="ts">
	import Pencil from '@lucide/svelte/icons/pencil';
	import { doseTimes, type Medication } from '@clinks/domain/care-record';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import PastToggle from '@clinks/ui/kit/PastToggle.svelte';
	import Pill from '@lucide/svelte/icons/pill';
	import AccordionSection from '#lib/components/kit/AccordionSection.svelte';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import { medicationHandlingLabels } from '#lib/features/care/record-fields';
	import { type CareRecord } from '#lib/features/care/care-record.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import MedicationForm from './MedicationForm.svelte';

	/** The medication plan as a table of morning, noon, evening and night, with who handles it; stopped ones below. */
	let { model }: { model: CareRecord } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const doseLabels = {
		doseMorning: 'ui.ws.record.dose_morning',
		doseNoon: 'ui.ws.record.dose_noon',
		doseEvening: 'ui.ws.record.dose_evening',
		doseNight: 'ui.ws.record.dose_night',
	} as const satisfies Record<(typeof doseTimes)[number], string>;
	let editing = $state<Medication | 'new' | null>(null);
	const open = $derived(editing !== null);
</script>

{#snippet table(rows: Medication[], caption: string, stopped: boolean)}
	<div class="@container">
		<table aria-label={caption} class="w-full text-[13px] [overflow-wrap:anywhere]">
			<thead class="text-muted-foreground border-b text-left text-xs @max-[30rem]:sr-only">
				<tr>
					<th scope="col" class="py-2 pe-2 font-medium">{workspace.t('ui.ws.record.medication')}</th>
					{#each doseTimes as time (time)}
						<th scope="col" class="w-10 px-1 py-2 text-center font-medium">{workspace.t(doseLabels[time])}</th>
					{/each}
					<th scope="col" class="px-2 py-2 font-medium">{workspace.t('ui.ws.record.handling')}</th>
					{#if model.canWrite && !stopped}<th scope="col" class="w-8">
							<span class="sr-only">{workspace.t('ui.action')}</span>
						</th>{/if}
				</tr>
			</thead>
			<tbody class="divide-y">
				{#each rows as medication (medication.id)}
					<tr class={stopped ? 'text-muted-foreground' : ''}>
						<th scope="row" class="py-2 pe-2 text-left font-medium">
							<span class={stopped ? 'line-through' : ''}>{medication.name}</span>
							<span class="text-muted-foreground block text-xs font-normal">
								{[
									medication.form,
									medication.asNeeded,
									stopped && medication.stoppedOn
										? workspace.t('ui.ws.record.stopped_on', { date: workspace.i18n.date(medication.stoppedOn) })
										: '',
								]
									.filter(Boolean)
									.join(' · ')}
							</span>
						</th>
						{#each doseTimes as time (time)}
							<td class="px-1 py-2 text-center tabular-nums">
								<span class="text-muted-foreground me-1 text-xs @min-[30rem]:hidden" aria-hidden="true">
									{workspace.t(doseLabels[time])}
								</span>{medication[time] || '–'}
							</td>
						{/each}
						<td class="handling px-2 py-2">
							<span class="text-muted-foreground me-1 text-xs @min-[30rem]:hidden">
								{workspace.t('ui.ws.record.handling')}
							</span>
							{#if medication.handling === 'reserve'}
								<StatusBadge tone="info" label={workspace.t(medicationHandlingLabels.reserve)} />
							{:else}
								{workspace.t(medicationHandlingLabels[medication.handling])}
							{/if}
						</td>
						{#if model.canWrite && !stopped}
							<td class="edit py-1">
								<Button
									variant="ghost"
									size="icon-sm"
									aria-label={workspace.t('ui.ws.record.medication_edit', { name: medication.name })}
									onclick={() => (editing = medication)}
								>
									<Pencil class="size-3.5" />
								</Button>
							</td>
						{/if}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{/snippet}

<AccordionSection
	section={{
		id: 'care.medications',
		icon: Pill,
		title: workspace.t('ui.ws.record.medications'),
		count: model.medications.length,
		add: model.canWrite
			? { label: workspace.t('ui.ws.record.medication_new'), onadd: () => (editing = 'new') }
			: undefined,
	}}
>
	{#if model.medications.length}
		{@render table(model.medications, workspace.t('ui.ws.record.medications'), false)}
	{:else}
		<p class="text-muted-foreground px-1 text-[13px]">{workspace.t('ui.ws.record.medications_none')}</p>
	{/if}
	{#if model.stopped.length}
		<PastToggle label={workspace.t('ui.ws.record.stopped', { count: model.stopped.length })}>
			{@render table(model.stopped, workspace.t('ui.ws.record.stopped', { count: model.stopped.length }), true)}
		</PastToggle>
	{/if}
</AccordionSection>

<Sheet.Root {open} onOpenChange={(value) => !value && (editing = null)}>
	<Sheet.Content closeLabel={workspace.t('ui.ws.close')} class="w-full data-[side=right]:sm:max-w-md">
		<Sheet.Header class="border-b">
			<Sheet.Title id="{uid}-title">
				{editing && editing !== 'new'
					? workspace.t('ui.ws.record.medication_edit', { name: editing.name })
					: workspace.t('ui.ws.record.medication_new')}
			</Sheet.Title>
		</Sheet.Header>
		<div class="overflow-y-auto px-4 pb-6">
			{#if editing}
				{@const current = editing === 'new' ? null : editing}
				<MedicationForm
					initial={current}
					defaultDay={model.day.value}
					actions={{
						save: async (input) => {
							await model.actions.saveMedication(current, input);
							editing = null;
						},
						stop: current
							? async () => {
									await model.actions.stopMedication(current);
									editing = null;
								}
							: null,
					}}
				/>
			{/if}
		</div>
	</Sheet.Content>
</Sheet.Root>

<style>
	@container (width < 30rem) {
		table,
		tbody {
			display: block;
		}
		tbody tr {
			display: grid;
			grid-template-columns: repeat(4, minmax(0, 1fr));
			align-items: center;
			padding-block: 0.4rem;
			row-gap: 0.2rem;
		}
		tbody th {
			grid-column: 1/-1;
			grid-row: 1;
			padding: 0;
		}
		tr:has(.edit) th {
			padding-inline-end: 2.5rem;
		}
		tbody td {
			padding: 0.125rem 0;
			text-align: start;
		}
		.handling {
			grid-column: 1/-1;
		}
		.edit {
			grid-row: 1;
			grid-column: 4;
			justify-self: end;
		}
	}
</style>
