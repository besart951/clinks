<script lang="ts">
	import { untrack } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash from '@lucide/svelte/icons/trash-2';
	import { isKlvCategory, klvCategories, type CareOrderItem } from '@clinks/domain/care-services';
	import { newId } from '@clinks/domain/ids';
	import type { CalendarDate } from '@clinks/domain/records';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import Choice from '#lib/components/common/Choice.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import { klvCategoryLabels, type CareOrderInput } from '#lib/features/care/care-services.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** The order as the physician wrote it: who, what for, how long, and the minutes per month of each service. */
	let { initial, onsave }: { initial: CareOrderInput; onsave: (input: CareOrderInput) => Promise<void> } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const start = untrack(() => initial);
	let doctor = $state(start.doctor),
		diagnoses = $state(start.diagnoses),
		validFrom = $state<string>(start.validFrom),
		validUntil = $state<string>(start.validUntil),
		assessedOn = $state<string>(start.assessedOn ?? ''),
		items = $state(start.items.map((item) => ({ ...item, minutes: String(item.minutesPerMonth) }))),
		error = $state(''),
		busy = $state(false);
	const categories = klvCategories.map((value) => ({ value, label: workspace.t(klvCategoryLabels[value]) }));

	function addItem() {
		items.push({ id: newId(), category: 'b', activity: '', minutesPerMonth: 0, minutes: '' });
	}

	function parsed(): CareOrderItem[] | null {
		const result: CareOrderItem[] = [];
		for (const item of items) {
			const minutes = Number(item.minutes);
			if (!item.activity.trim() || !Number.isInteger(minutes) || minutes <= 0 || !isKlvCategory(item.category))
				return null;
			result.push({ id: item.id, category: item.category, activity: item.activity.trim(), minutesPerMonth: minutes });
		}
		return result;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const list = parsed();
		if (!doctor.trim() || !validFrom || !validUntil || validUntil < validFrom || !list)
			return void (error = workspace.t('error.validation'));
		busy = true;
		error = '';
		try {
			await onsave({
				doctor: doctor.trim(),
				diagnoses: diagnoses.trim(),
				validFrom: validFrom as CalendarDate,
				validUntil: validUntil as CalendarDate,
				assessedOn: (assessedOn || null) as CalendarDate | null,
				items: list,
			});
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		} finally {
			busy = false;
		}
	}
</script>

<form class="@container grid gap-4 pt-2" onsubmit={submit}>
	<FormField id="{uid}-doctor" label={workspace.t('ui.ws.care.order_doctor')}>
		<Input id="{uid}-doctor" bind:value={doctor} required />
	</FormField>
	<FormField id="{uid}-diag" label={workspace.t('ui.ws.care.order_diagnoses')}>
		<Textarea id="{uid}-diag" rows={2} bind:value={diagnoses} />
	</FormField>
	<div class="grid gap-3 @md:grid-cols-3">
		<FormField id="{uid}-from" label={workspace.t('ui.ws.care.order_valid_from')}>
			<Input id="{uid}-from" type="date" bind:value={validFrom} required />
		</FormField>
		<FormField id="{uid}-until" label={workspace.t('ui.ws.care.order_valid_until')}>
			<Input id="{uid}-until" type="date" bind:value={validUntil} min={validFrom} required />
		</FormField>
		<FormField id="{uid}-assessed" label={workspace.t('ui.ws.care.order_assessed')}>
			<Input id="{uid}-assessed" type="date" bind:value={assessedOn} />
		</FormField>
	</div>
	<fieldset class="grid gap-3">
		<legend class="mb-2 text-sm font-medium">{workspace.t('ui.ws.care.order_items')}</legend>
		{#each items as item, index (item.id)}
			<div class="bg-muted/40 grid grid-cols-[minmax(0,1fr)_5.5rem_auto] items-end gap-2 rounded-lg border p-3">
				<FormField id="{uid}-cat-{index}" label={workspace.t('ui.ws.care.category')} class="col-span-3">
					<Choice id="{uid}-cat-{index}" bind:value={item.category} options={categories} />
				</FormField>
				<FormField id="{uid}-act-{index}" label={workspace.t('ui.ws.care.activity')}>
					<Input id="{uid}-act-{index}" bind:value={item.activity} />
				</FormField>
				<FormField id="{uid}-min-{index}" label={workspace.t('ui.ws.care.minutes')}>
					<Input id="{uid}-min-{index}" inputmode="numeric" bind:value={item.minutes} />
				</FormField>
				<Button
					type="button"
					variant="ghost"
					size="icon"
					class="touch-target"
					aria-label={workspace.t('ui.ws.care.order_item_remove')}
					onclick={() => items.splice(index, 1)}
				>
					<Trash class="size-4" />
				</Button>
			</div>
		{/each}
		<Button type="button" variant="outline" size="sm" class="justify-self-start" onclick={addItem}>
			<Plus class="size-4" />{workspace.t('ui.ws.care.outside_add')}
		</Button>
	</fieldset>
	{#if error}<p class="text-destructive text-sm" role="alert">{error}</p>{/if}
	<Button type="submit" class="justify-self-start" disabled={busy}>{workspace.t('ui.ws.care.order_save')}</Button>
</form>
