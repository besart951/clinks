<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import { statutoryInterestRate, type InvoiceSettings } from '@clinks/domain/invoicing';
	import type { Rappen } from '@clinks/domain/records';
	import FormField from '#lib/components/common/FormField.svelte';
	import MoneyInput from '#lib/components/common/MoneyInput.svelte';
	import PercentInput from '#lib/components/common/PercentInput.svelte';
	import type { CompanySettingsModel } from '#lib/features/settings/settings.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/**
	 * The reminders as one sentence («3 Stufen · je 10 Tage · ohne Gebühr»); «Anpassen» opens the levels and the default
	 * interest together, as one group saved with «Mahnwesen speichern».
	 */
	let { settings, model }: { settings: InvoiceSettings; model: CompanySettingsModel } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	let draft = $state<{
		reminders: { days: number; fee: Rappen | null; text: string }[];
		interest: boolean;
		rate: number | null;
	} | null>(null);
	let error = $state(''),
		busy = $state(false);

	function adjust() {
		draft = {
			reminders: settings.reminders.map((step) => ({ ...step, fee: step.fee as Rappen })),
			interest: settings.defaultInterest,
			rate: settings.interestRate ?? statutoryInterestRate,
		};
		error = '';
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (!draft || busy) return;
		const days = draft.reminders.every((step) => Number.isInteger(step.days) && step.days >= 1 && step.days <= 90);
		const fees = draft.reminders.every((step) => step.fee !== null && step.fee >= 0 && step.fee <= 10_000);
		const rate = !draft.interest || (draft.rate !== null && draft.rate > 0 && draft.rate <= 2000);
		error = !days
			? workspace.t('ui.ws.settings.reminder_days_invalid')
			: !fees
				? workspace.t('ui.ws.settings.reminder_fee_invalid')
				: !rate
					? workspace.t('ui.ws.settings.interest_rate_invalid')
					: '';
		if (error) return;
		busy = true;
		const saved = await model.saveReminders({
			reminders: draft.reminders.map((step) => ({ days: step.days, fee: step.fee ?? 0, text: step.text.trim() })),
			defaultInterest: draft.interest,
			interestRate: draft.rate ?? statutoryInterestRate,
		});
		busy = false;
		if (saved) draft = null;
	}
</script>

{#if !draft}
	<div class="flex flex-wrap items-center justify-between gap-3 px-1">
		<p class="text-sm">{model.reminderSummary(settings)}</p>
		<Button variant="outline" size="sm" onclick={adjust}>{workspace.t('ui.ws.settings.reminders_adjust')}</Button>
	</div>
{:else}
	<form class="@container grid gap-5" onsubmit={save} novalidate>
		{#each draft.reminders as step, index (index)}
			<fieldset class="grid gap-3">
				<legend class="mb-1 text-[13px] font-medium">
					{workspace.t('ui.ws.settings.reminder_level', { level: index + 1 })}
				</legend>
				<div class="grid gap-3 @md:grid-cols-2">
					<FormField id="{uid}-days-{index}" label={workspace.t('ui.ws.settings.reminder_days')}>
						<Input id="{uid}-days-{index}" type="number" min={1} max={90} required bind:value={step.days} />
					</FormField>
					<FormField id="{uid}-fee-{index}" label={workspace.t('ui.ws.settings.reminder_fee')}>
						<MoneyInput id="{uid}-fee-{index}" bind:value={step.fee} />
					</FormField>
				</div>
				<FormField id="{uid}-text-{index}" label={workspace.t('ui.ws.settings.reminder_text')}>
					<Textarea
						id="{uid}-text-{index}"
						rows={2}
						maxlength={1000}
						placeholder={workspace.t('ui.ws.settings.reminder_default_text')}
						bind:value={step.text}
					/>
				</FormField>
			</fieldset>
		{/each}
		<fieldset class="grid gap-3 border-t pt-4">
			<legend class="sr-only">{workspace.t('ui.ws.settings.default_interest')}</legend>
			<label class="flex min-h-10 items-center justify-between gap-3 pe-3 text-sm" for="{uid}-interest">
				{workspace.t('ui.ws.settings.default_interest')}
				<Switch id="{uid}-interest" bind:checked={draft.interest} />
			</label>
			{#if draft.interest}
				<FormField id="{uid}-rate" label={workspace.t('ui.ws.settings.interest_rate')} class="@md:max-w-48">
					<PercentInput id="{uid}-rate" bind:value={draft.rate} />
				</FormField>
			{/if}
		</fieldset>
		{#if error}<p class="text-destructive text-sm" role="alert">{error}</p>{/if}
		<div class="flex flex-wrap justify-end gap-2">
			<Button type="button" variant="ghost" onclick={() => (draft = null)}>{workspace.t('ui.ws.cancel')}</Button>
			<Button type="submit" disabled={busy}>{workspace.t('ui.ws.settings.reminders_save')}</Button>
		</div>
	</form>
{/if}
