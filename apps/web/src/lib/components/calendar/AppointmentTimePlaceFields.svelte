<script lang="ts">
	import Clock from '@lucide/svelte/icons/clock';
	import Plus from '@lucide/svelte/icons/plus';
	import Check from '@lucide/svelte/icons/check';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { streetLine } from '@clinks/domain/address';
	import MapLink from '#lib/components/common/MapLink.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import type { PartyView } from '#lib/data/parties';
	import { durationPresets, type AppointmentFormModel } from '#lib/features/calendar/appointment-form.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import AppointmentSection from './AppointmentSection.svelte';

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
	const durationText = $derived(
		duration >= 60 && duration % 60 === 0
			? workspace.t('ui.ws.calendar.hours_short', { hours: duration / 60 })
			: workspace.t('ui.ws.calendar.minutes_short', { minutes: duration }),
	);
	const addition =
		'text-muted-foreground hover:text-foreground inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 text-xs font-medium pointer-coarse:min-h-11';
</script>

<AppointmentSection heading={workspace.t('ui.ws.calendar.time_place')} icon={Clock}>
	{#snippet aside()}
		<span class="bg-muted text-muted-foreground rounded-md border px-2 py-0.5 text-[11px] font-medium tabular-nums">
			{workspace.t('ui.ws.calendar.duration_value', { duration: durationText })}
		</span>
	{/snippet}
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

	<div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
		{#if canWrite}
			<div class="flex flex-wrap items-center gap-1.5" role="group" aria-labelledby="a-duration-label">
				<span id="a-duration-label" class="text-muted-foreground me-1 text-[11px]">
					{workspace.t('ui.ws.calendar.duration')}
				</span>
				{#each durationPresets as minutes (minutes)}
					<button
						type="button"
						class="text-muted-foreground hover:text-foreground aria-pressed:border-primary/50 aria-pressed:bg-primary/10 aria-pressed:text-foreground min-h-7 rounded-lg border px-2.5 text-xs font-medium tabular-nums pointer-coarse:min-h-11"
						aria-pressed={duration === minutes}
						onclick={() => form.setDuration(minutes)}
					>
						{workspace.t('ui.ws.calendar.minutes_short', { minutes })}
					</button>
				{/each}
			</div>
			<div class="flex flex-wrap items-center gap-1">
				{#if form.value.kind === 'spitex' && !form.windowEnabled}
					<button
						type="button"
						class={addition}
						aria-label={workspace.t('ui.ws.calendar.add_window')}
						onclick={() => (form.windowEnabled = true)}
					>
						<Plus class="size-3.5" aria-hidden="true" />{workspace.t('ui.ws.calendar.arrival_window')}
					</button>
				{/if}
				{#if !editLocation && !form.value.location}
					<button
						type="button"
						class={addition}
						aria-label={workspace.t('ui.ws.calendar.add_location')}
						onclick={() => (editLocation = true)}
					>
						<Plus class="size-3.5" aria-hidden="true" />{workspace.t('ui.ws.calendar.location')}
					</button>
				{/if}
			</div>
		{/if}
	</div>

	{#if form.value.kind === 'spitex' && form.windowEnabled}
		<div class="grid gap-2 border-t border-dashed pt-3">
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
			{#if canWrite}<Button variant="ghost" size="sm" class="justify-self-start" onclick={() => form.removeWindow()}>
					{workspace.t('ui.ws.calendar.remove_window')}
				</Button>{/if}
		</div>
	{/if}

	{#if editLocation || form.value.location}
		<div class="grid gap-1.5 border-t border-dashed pt-3">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<label for="a-location" class="text-sm font-medium">{workspace.t('ui.ws.calendar.location')}</label>
				<span class="flex items-center gap-3">
					{#if form.locationFromClient}
						<span class="inline-flex items-center gap-1 text-[11px] text-green-700 dark:text-green-400">
							<Check class="size-3" aria-hidden="true" />{workspace.t('ui.ws.calendar.address_from_client')}
						</span>
					{/if}
					{#if canWrite}<button
							type="button"
							class="text-muted-foreground hover:text-destructive min-h-7 text-[11px] pointer-coarse:min-h-11"
							onclick={() => {
								form.setLocation('');
								editLocation = false;
							}}
						>
							{workspace.t('ui.ws.calendar.remove_location')}
						</button>{/if}
				</span>
			</div>
			<div class="flex items-center gap-1">
				<Input
					id="a-location"
					value={form.value.location}
					readonly={!canWrite}
					oninput={(event) => form.setLocation(event.currentTarget.value)}
				/>
				{#if form.value.location.trim()}<MapLink place={form.value.location} class="size-9" />{/if}
			</div>
		</div>
	{/if}
	{#if canWrite && form.value.kind === 'spitex' && suggestedAddress && !form.value.location}
		<Button
			class="h-auto max-w-full justify-self-start whitespace-normal break-words"
			variant="ghost"
			size="sm"
			onclick={() => form.chooseParty(form.value.partyId, suggestedAddress)}
		>
			{workspace.t('ui.ws.calendar.use_address', { address: suggestedAddress })}
		</Button>{/if}
</AppointmentSection>
