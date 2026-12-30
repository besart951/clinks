<script lang="ts">
	import { untrack } from 'svelte';
	import { doseTimes, isMedicationHandling, medicationHandlings, type Medication } from '@clinks/domain/care-record';
	import type { CalendarDate } from '@clinks/domain/records';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import FormField from '#lib/components/common/FormField.svelte';
	import ToggleChoice from '#lib/components/common/ToggleChoice.svelte';
	import { medicationHandlingLabels } from '#lib/features/care/record-fields';
	import { type MedicationInput } from '#lib/features/care/record-actions';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** One line of the medication plan: name, form, the four doses, reserve use, who handles it and since when. */
	let {
		initial,
		defaultDay,
		actions,
	}: {
		initial: Medication | null;
		defaultDay: CalendarDate;
		actions: { save: (input: MedicationInput) => Promise<void>; stop: (() => Promise<void>) | null };
	} = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const start = untrack(() => initial);
	let draft = $state({
		name: start?.name ?? '',
		form: start?.form ?? '',
		doseMorning: start?.doseMorning ?? '',
		doseNoon: start?.doseNoon ?? '',
		doseEvening: start?.doseEvening ?? '',
		doseNight: start?.doseNight ?? '',
		asNeeded: start?.asNeeded ?? '',
		handling: start?.handling ?? 'spitex_prepares',
		prescribedBy: start?.prescribedBy ?? '',
		validFrom: untrack(() => start?.validFrom ?? defaultDay) as string,
	});
	let error = $state(''),
		busy = $state(false);
	const doseLabels = {
		doseMorning: 'ui.ws.record.dose_morning_long',
		doseNoon: 'ui.ws.record.dose_noon_long',
		doseEvening: 'ui.ws.record.dose_evening_long',
		doseNight: 'ui.ws.record.dose_night_long',
	} as const satisfies Record<(typeof doseTimes)[number], string>;

	async function run(action: () => Promise<void>) {
		if (busy) return;
		busy = true;
		error = '';
		try {
			await action();
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		} finally {
			busy = false;
		}
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!draft.name.trim() || !draft.validFrom || !isMedicationHandling(draft.handling))
			return void (error = workspace.t('error.validation'));
		const handling = draft.handling;
		return run(() =>
			actions.save({
				...draft,
				name: draft.name.trim(),
				handling,
				validFrom: draft.validFrom as CalendarDate,
				stoppedOn: start?.stoppedOn ?? null,
			}),
		);
	}
</script>

<form class="grid gap-4 pt-2" onsubmit={submit}>
	<FormField id="{uid}-name" label={workspace.t('ui.ws.record.medication')}>
		<Input id="{uid}-name" bind:value={draft.name} required />
	</FormField>
	<FormField id="{uid}-form" label={workspace.t('ui.ws.record.medication_form')}>
		<Input id="{uid}-form" bind:value={draft.form} />
	</FormField>
	<fieldset class="grid gap-2">
		<legend class="mb-1 text-sm font-medium">{workspace.t('ui.ws.record.doses')}</legend>
		<div class="grid grid-cols-4 gap-2">
			{#each doseTimes as time (time)}
				<FormField id="{uid}-{time}" label={workspace.t(doseLabels[time])}>
					<Input id="{uid}-{time}" class="text-center" bind:value={draft[time]} />
				</FormField>
			{/each}
		</div>
	</fieldset>
	<FormField
		id="{uid}-reserve"
		label={workspace.t('ui.ws.record.as_needed')}
		feedback={{ hint: workspace.t('ui.ws.record.as_needed_hint') }}
	>
		<Input id="{uid}-reserve" bind:value={draft.asNeeded} />
	</FormField>
	<ToggleChoice
		choice={{
			id: `${uid}-handling`,
			label: workspace.t('ui.ws.record.handling'),
			look: 'pills',
			options: medicationHandlings.map((value) => ({ value, label: workspace.t(medicationHandlingLabels[value]) })),
		}}
		value={draft.handling}
		onchange={(value) => isMedicationHandling(value) && (draft.handling = value)}
	/>
	<div class="grid grid-cols-2 gap-3">
		<FormField id="{uid}-by" label={workspace.t('ui.ws.record.prescribed_by')}>
			<Input id="{uid}-by" bind:value={draft.prescribedBy} />
		</FormField>
		<FormField id="{uid}-from" label={workspace.t('ui.ws.record.valid_from')}>
			<Input id="{uid}-from" type="date" bind:value={draft.validFrom} required />
		</FormField>
	</div>
	{#if error}<p class="text-destructive text-sm" role="alert">{error}</p>{/if}
	<div class="flex flex-wrap gap-2">
		<Button type="submit" disabled={busy}>{workspace.t('ui.save')}</Button>
		{#if actions.stop}
			<Button type="button" variant="outline" disabled={busy} onclick={() => run(actions.stop!)}>
				{workspace.t('ui.ws.record.medication_stop')}
			</Button>
		{/if}
	</div>
</form>
