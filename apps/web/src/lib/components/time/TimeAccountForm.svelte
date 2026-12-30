<script lang="ts">
	import { untrack } from 'svelte';
	import { swissCantons } from '@clinks/domain/swiss-holidays';
	import type { CalendarDate } from '@clinks/domain/records';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import Choice from '#lib/components/common/Choice.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import type { AccountInput } from '#lib/features/time/time-accounts.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** A person's account of the year as the approver sets it: vacation, carry-overs, start and work canton. */
	let {
		initial,
		onsave,
		transfer,
	}: {
		transfer?: { days: number; year: number };
		initial: AccountInput;
		onsave: (input: AccountInput) => Promise<void>;
	} = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const start = untrack(() => initial);
	let employment = $state({ from: start.employedFrom ?? '', until: start.employedUntil ?? '' });
	let vacation = $state(String(start.vacationTenths / 10)),
		carryDays = $state(String(start.carryoverVacationTenths / 10)),
		carryHours = $state(String(Math.round((start.carryoverMinutes / 60) * 100) / 100)),
		startsOn = $state(start.startsOn ?? ''),
		canton = $state(start.canton ?? ''),
		error = $state(''),
		busy = $state(false);
	const number = (value: string) => Number(value.replace(',', '.'));

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const values = [number(vacation), number(carryDays), number(carryHours)];
		if (values.some((value) => !Number.isFinite(value))) return void (error = workspace.t('error.validation'));
		if (employment.from && employment.until && employment.from > employment.until)
			return void (error = workspace.t('ui.ws.vacation.employment'));
		busy = true;
		error = '';
		try {
			await onsave({
				employedFrom: employment.from || null,
				employedUntil: employment.until || null,
				vacationTenths: Math.round(values[0] * 10),
				carryoverVacationTenths: Math.round(values[1] * 10),
				carryoverMinutes: Math.round(values[2] * 60),
				startsOn: (startsOn || null) as CalendarDate | null,
				canton: (swissCantons as readonly string[]).includes(canton) ? (canton as AccountInput['canton']) : null,
			});
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		} finally {
			busy = false;
		}
	}
</script>

<form class="@container grid gap-4" onsubmit={submit}>
	<div class="grid grid-cols-1 items-end gap-3 @min-[21rem]:grid-cols-2">
		<FormField id="{uid}-entry" label={workspace.t('ui.ws.vacation.entry')}>
			<Input id="{uid}-entry" type="date" bind:value={employment.from} />
		</FormField>
		<FormField id="{uid}-exit" label={workspace.t('ui.ws.vacation.exit')}>
			<Input id="{uid}-exit" type="date" bind:value={employment.until} />
		</FormField>
		<FormField id="{uid}-vac" label={workspace.t('ui.ws.time.acc_form_vacation')}>
			<Input id="{uid}-vac" inputmode="decimal" bind:value={vacation} />
		</FormField>
		<FormField id="{uid}-carry" label={workspace.t('ui.ws.time.acc_form_carry_days')}>
			<Input id="{uid}-carry" inputmode="decimal" bind:value={carryDays} />
		</FormField>
		{#if transfer}<button
				type="button"
				class="text-primary @min-[16rem]:col-span-2 text-start text-sm hover:underline"
				onclick={() => (carryDays = String(transfer?.days ?? 0))}
			>
				{workspace.t('ui.ws.vacation.transfer', { year: transfer.year, days: workspace.i18n.number(transfer.days) })}
			</button>{/if}
		<FormField id="{uid}-hours" label={workspace.t('ui.ws.time.acc_form_carry_hours')}>
			<Input id="{uid}-hours" inputmode="decimal" bind:value={carryHours} />
		</FormField>
		<FormField id="{uid}-start" label={workspace.t('ui.ws.time.acc_form_start')}>
			<Input id="{uid}-start" type="date" aria-describedby="{uid}-start-hint" bind:value={startsOn} />
		</FormField>
		<p id="{uid}-start-hint" class="text-muted-foreground @min-[16rem]:col-start-2 -mt-1.5 text-xs">
			{workspace.t('ui.ws.time.acc_form_start_hint')}
		</p>
	</div>
	<FormField id="{uid}-canton" label={workspace.t('ui.ws.time.acc_form_canton')}>
		<Choice
			field={{ id: `${uid}-canton`, searchable: true, placeholder: workspace.t('ui.ws.time.acc_form_canton_none') }}
			bind:value={canton}
			options={[
				{ value: '', label: workspace.t('ui.ws.time.acc_form_canton_none') },
				...swissCantons.map((code) => ({ value: code, label: code })),
			]}
		/>
	</FormField>
	{#if error}<p class="text-destructive text-sm" role="alert">{error}</p>{/if}
	<Button type="submit" variant="outline" class="justify-self-start" disabled={busy}>
		{workspace.t('ui.ws.time.acc_form_save')}
	</Button>
</form>
