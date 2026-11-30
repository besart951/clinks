<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { streetLine } from '@clinks/domain/address';
	import MapLink from '#lib/components/common/MapLink.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import type { PartyView } from '#lib/data/parties';
	import type { AppointmentFormModel } from '#lib/features/calendar/appointment-form.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		form,
		contact,
		canWrite,
		editLocation = $bindable(),
	}: { form: AppointmentFormModel; contact: PartyView | null; canWrite: boolean; editLocation: boolean } = $props();
	const workspace = useWorkspace();
	/** Offered for a Spitex visit only: where the client is cared for. */
	const careAddress = $derived(contact?.care.address ?? null);
	const suggestedAddress = $derived(
		careAddress ? [streetLine(careAddress), careAddress.city].filter(Boolean).join(', ') : '',
	);
</script>

<fieldset class="min-w-0 space-y-3 border-t pt-3">
	<legend class="pe-2 text-sm font-semibold">{workspace.t('ui.ws.calendar.time_place')}</legend>
	<!-- On a phone the date takes its own row, so the times have room for «07:30». -->
	<div class="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1fr)_6.5rem_6.5rem]">
		<FormField id="a-date" label={workspace.t('ui.ws.calendar.date')} class="col-span-2 sm:col-span-1">
			<Input id="a-date" type="date" bind:value={form.value.date} />
		</FormField>
		<FormField id="a-start" label={workspace.t('ui.from')}>
			<Input id="a-start" type="time" step="300" bind:value={form.value.startTime} />
		</FormField>
		<FormField id="a-end" label={workspace.t('ui.to')} error={form.fields.end}>
			<Input id="a-end" type="time" step="300" bind:value={form.value.endTime} aria-invalid={!!form.fields.end} />
		</FormField>
	</div>
	{#if form.value.kind === 'spitex'}
		{#if form.windowEnabled}
			<div class="grid grid-cols-2 gap-3">
				<FormField id="a-window-from" label={workspace.t('ui.ws.spitex.window_from')} error={form.fields.windowFrom}>
					<Input
						id="a-window-from"
						type="time"
						step="300"
						aria-invalid={!!form.fields.windowFrom}
						aria-describedby={form.fields.windowFrom ? 'a-window-from-error' : undefined}
						bind:value={form.value.windowFrom}
					/>
				</FormField>
				<FormField id="a-window-to" label={workspace.t('ui.ws.spitex.window_to')} error={form.fields.windowTo}>
					<Input
						id="a-window-to"
						type="time"
						step="300"
						aria-invalid={!!form.fields.windowTo}
						aria-describedby={form.fields.windowTo ? 'a-window-to-error' : undefined}
						bind:value={form.value.windowTo}
					/>
				</FormField>
			</div>
			{#if canWrite}<Button variant="ghost" size="sm" onclick={() => form.removeWindow()}>
					{workspace.t('ui.ws.calendar.remove_window')}
				</Button>{/if}
		{:else if canWrite}<Button variant="outline" size="sm" onclick={() => (form.windowEnabled = true)}>
				{workspace.t('ui.ws.calendar.add_window')}
			</Button>{/if}{/if}
	{#if editLocation}
		<FormField id="a-location" label={workspace.t('ui.ws.calendar.location')}>
			<div class="flex items-center gap-1">
				<Input id="a-location" bind:value={form.value.location} />
				{#if form.value.location.trim()}<MapLink place={form.value.location} class="size-8" />{/if}
			</div>
		</FormField>
	{:else if form.value.location}
		<div class="flex flex-wrap items-center gap-2">
			<span class="min-w-0 break-words">{form.value.location}</span><MapLink
				place={form.value.location}
				class="size-8"
			/>{#if canWrite}<Button variant="ghost" size="sm" onclick={() => (editLocation = true)}>
					{workspace.t('ui.ws.calendar.edit_location')}
				</Button>{/if}
		</div>
	{:else if canWrite}<Button variant="outline" size="sm" onclick={() => (editLocation = true)}>
			{workspace.t('ui.ws.calendar.add_location')}
		</Button>{/if}
	{#if canWrite && form.value.kind === 'spitex' && suggestedAddress && !form.value.location}
		<Button
			class="h-auto max-w-full whitespace-normal break-words"
			variant="ghost"
			size="sm"
			onclick={() => (form.value.location = suggestedAddress)}
		>
			{workspace.t('ui.ws.calendar.use_address', { address: suggestedAddress })}
		</Button>{/if}
</fieldset>
