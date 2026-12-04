<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import * as Field from '@clinks/ui/components/ui/field';
	import { Badge } from '@clinks/ui/components/ui/badge';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { streetLine } from '@clinks/domain/address';
	import MapLink from '#lib/components/common/MapLink.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import ToggleChoice from '#lib/components/common/ToggleChoice.svelte';
	import type { PartyView } from '#lib/data/parties';
	import { durationPresets, type AppointmentFormModel } from '#lib/features/calendar/appointment-form.svelte';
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
	const duration = $derived(form.duration);
	const minutes = (value: number) => workspace.t('ui.ws.calendar.minutes_short', { minutes: value });
	const durationText = $derived(
		duration >= 60 && duration % 60 === 0
			? workspace.t('ui.ws.calendar.hours_short', { hours: duration / 60 })
			: minutes(duration),
	);
	const showLocation = $derived(editLocation || !!form.value.location);
</script>

<Field.Set class="min-w-0 gap-3">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<Field.Legend class="mb-0">{workspace.t('ui.ws.calendar.time_place')}</Field.Legend>
		<Badge variant="secondary" class="tabular-nums">
			{workspace.t('ui.ws.calendar.duration_value', { duration: durationText })}
		</Badge>
	</div>
	<!-- On a phone the date takes its own row, so the times have room for «07:30». -->
	<div class="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1fr)_7rem_7rem]">
		<FormField id="a-date" label={workspace.t('ui.ws.calendar.date')} class="col-span-2 sm:col-span-1">
			<Input id="a-date" type="date" bind:value={form.value.date} />
		</FormField>
		<FormField id="a-start" label={workspace.t('ui.from')}>
			<Input
				id="a-start"
				type="time"
				step="300"
				value={form.value.startTime}
				onchange={(event) => form.setStart(event.currentTarget.value)}
			/>
		</FormField>
		<FormField id="a-end" label={workspace.t('ui.to')} error={form.fields.end}>
			<Input id="a-end" type="time" step="300" bind:value={form.value.endTime} aria-invalid={!!form.fields.end} />
		</FormField>
	</div>
	{#if canWrite}
		<ToggleChoice
			choice={{
				id: 'a-duration',
				label: workspace.t('ui.ws.calendar.duration'),
				options: durationPresets.map((value) => ({ value: String(value), label: minutes(value) })),
				wrap: true,
			}}
			value={String(duration)}
			onchange={(value) => form.setDuration(Number(value))}
		/>
	{/if}

	{#if form.value.kind === 'spitex' && form.windowEnabled}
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
	{/if}

	{#if showLocation}
		<FormField
			id="a-location"
			label={workspace.t('ui.ws.calendar.location')}
			hint={form.locationFromClient ? workspace.t('ui.ws.calendar.address_from_client') : undefined}
		>
			<div class="flex items-center gap-1">
				<Input
					id="a-location"
					value={form.value.location}
					readonly={!canWrite}
					aria-describedby={form.locationFromClient ? 'a-location-hint' : undefined}
					oninput={(event) => form.setLocation(event.currentTarget.value)}
				/>
				{#if form.value.location.trim()}<MapLink place={form.value.location} class="size-8" />{/if}
			</div>
		</FormField>
	{/if}

	{#if canWrite}
		<div class="flex flex-wrap gap-2">
			{#if form.value.kind === 'spitex'}
				{#if form.windowEnabled}
					<Button variant="ghost" size="sm" onclick={() => form.removeWindow()}>
						<X class="size-4" />{workspace.t('ui.ws.calendar.remove_window')}
					</Button>
				{:else}
					<Button variant="outline" size="sm" onclick={() => (form.windowEnabled = true)}>
						<Plus class="size-4" />{workspace.t('ui.ws.calendar.add_window')}
					</Button>
				{/if}
			{/if}
			{#if showLocation}
				<Button
					variant="ghost"
					size="sm"
					onclick={() => {
						form.setLocation('');
						editLocation = false;
					}}
				>
					<X class="size-4" />{workspace.t('ui.ws.calendar.remove_location')}
				</Button>
			{:else}
				<Button variant="outline" size="sm" onclick={() => (editLocation = true)}>
					<Plus class="size-4" />{workspace.t('ui.ws.calendar.add_location')}
				</Button>
			{/if}
			{#if form.value.kind === 'spitex' && suggestedAddress && !form.value.location}
				<Button
					class="h-auto max-w-full whitespace-normal break-words"
					variant="ghost"
					size="sm"
					onclick={() => form.chooseParty(form.value.partyId, suggestedAddress)}
				>
					{workspace.t('ui.ws.calendar.use_address', { address: suggestedAddress })}
				</Button>
			{/if}
		</div>
	{/if}
</Field.Set>
