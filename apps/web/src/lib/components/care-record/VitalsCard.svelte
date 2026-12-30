<script lang="ts">
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import { vitalFields } from '@clinks/domain/care-record';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import Activity from '@lucide/svelte/icons/activity';
	import AccordionSection from '#lib/components/kit/AccordionSection.svelte';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import ToggleChoice from '#lib/components/common/ToggleChoice.svelte';
	import { vitalLabels, vitalText, vitalUnit } from '#lib/features/care/record-fields';
	import { type CareRecord } from '#lib/features/care/care-record.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import PressureChart from './PressureChart.svelte';
	import VitalLimitsForm from './VitalLimitsForm.svelte';
	import VitalSignsForm from './VitalSignsForm.svelte';

	/** The latest value of each kind, blood pressure as a chart or a table, and for planners recording and limits. */
	let { model }: { model: CareRecord } = $props();
	const workspace = useWorkspace();
	const latest = $derived(model.latest);
	const flagged = $derived(
		new Set(
			model
				.warnings(Object.fromEntries(vitalFields.map((field) => [field, latest[field]?.value ?? null])))
				.map((w) => w.field),
		),
	);
	let view = $state('chart'),
		recording = $state(false),
		limiting = $state(false);
</script>

<AccordionSection
	section={{
		id: 'care.vitals',
		icon: Activity,
		title: workspace.t('ui.ws.record.vitals'),
		add: model.canWrite
			? { label: workspace.t('ui.ws.record.vital_record'), onadd: () => (recording = true) }
			: undefined,
	}}
>
	{#if model.vitals.length}
		<dl class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-2 [overflow-wrap:anywhere]">
			{#each vitalFields as field (field)}
				{@const entry = latest[field]}
				{#if entry}
					<div class="bg-muted/40 rounded-lg border px-3 py-2">
						<dt class="text-muted-foreground text-xs">{workspace.t(vitalLabels[field])}</dt>
						<dd class="flex flex-wrap items-baseline gap-x-1.5">
							<span class="text-base font-semibold tabular-nums">{vitalText(field, entry.value)}</span>
							<span class="text-muted-foreground text-xs">{vitalUnit(field)}</span>
							{#if flagged.has(field)}<StatusBadge
									tone="warning"
									label={workspace.t('ui.ws.record.out_of_range')}
								/>{/if}
						</dd>
						<dd class="text-muted-foreground text-xs">{workspace.i18n.dateTime(entry.at)}</dd>
					</div>
				{/if}
			{/each}
		</dl>
		{#if model.pressure.length > 1}
			<div class="flex flex-wrap items-center justify-between gap-2">
				<h3 class="text-sm font-medium">{workspace.t('ui.ws.record.pressure')}</h3>
				<ToggleChoice
					choice={{
						id: 'pressure-view',
						label: workspace.t('ui.ws.record.pressure_view'),
						look: 'segmented',
						quiet: true,
						options: [
							{ value: 'chart', label: workspace.t('ui.ws.record.view_chart') },
							{ value: 'table', label: workspace.t('ui.ws.record.view_table') },
						],
					}}
					value={view}
					onchange={(value) => (view = value)}
				/>
			</div>
			{#if view === 'chart'}
				<PressureChart
					chart={{
						readings: model.pressure,
						limit: model.limits.systolic ?? { max: 160 },
						label: workspace.t('ui.ws.record.pressure_label', { count: model.pressure.length }),
					}}
				/>
			{:else}
				<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
				<div
					tabindex="0"
					role="region"
					aria-labelledby="pressure-caption"
					class="max-h-64 overflow-auto rounded-lg border"
				>
					<table class="w-full text-sm">
						<caption id="pressure-caption" class="sr-only">{workspace.t('ui.ws.record.pressure')}</caption>
						<thead class="bg-card text-muted-foreground sticky top-0 text-left text-xs">
							<tr>
								<th scope="col" class="px-3 py-2 font-medium">{workspace.t('ui.ws.record.measured_at')}</th>
								<th scope="col" class="px-3 py-2 text-right font-medium">mmHg</th>
								<th scope="col" class="px-3 py-2 text-right font-medium">{workspace.t('ui.ws.record.vital_pulse')}</th>
							</tr>
						</thead>
						<tbody class="divide-y">
							{#each [...model.pressure].reverse() as reading (reading.id)}
								<tr>
									<td class="px-3 py-1.5">{workspace.i18n.dateTime(reading.measuredAt)}</td>
									<td class="px-3 py-1.5 text-right tabular-nums">{reading.systolic}/{reading.diastolic}</td>
									<td class="px-3 py-1.5 text-right tabular-nums">{reading.pulse ?? '–'}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
		{/if}
	{:else}
		<p class="text-muted-foreground px-1 text-[13px]">{workspace.t('ui.ws.record.vitals_none')}</p>
	{/if}
	{#if model.canWrite}
		<div class="mt-2 flex flex-wrap gap-2">
			<Button variant="ghost" size="sm" onclick={() => (limiting = true)}>
				<SlidersHorizontal class="size-4" />{workspace.t('ui.ws.record.limits')}
			</Button>
		</div>
	{/if}
</AccordionSection>

<Dialog.Root bind:open={recording}>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
		<Dialog.Header><Dialog.Title>{workspace.t('ui.ws.record.vital_record')}</Dialog.Title></Dialog.Header>
		{#if recording}
			<VitalSignsForm
				warn={(values) => model.warnings(values)}
				onsave={async (values, note) => {
					await model.actions.addVital(values, note, null);
					recording = false;
				}}
			/>
		{/if}
	</Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={limiting}>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
		<Dialog.Header>
			<Dialog.Title>{workspace.t('ui.ws.record.limits')}</Dialog.Title>
			<Dialog.Description>{workspace.t('ui.ws.record.limits_text')}</Dialog.Description>
		</Dialog.Header>
		{#if limiting}
			<VitalLimitsForm
				initial={model.limits}
				onsave={async (limits) => {
					await model.actions.saveLimits(limits);
					limiting = false;
				}}
			/>
		{/if}
	</Dialog.Content>
</Dialog.Root>
