<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import * as Field from '@clinks/ui/components/ui/field';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import MapLink from '#lib/components/common/MapLink.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import ToggleChoice from '#lib/components/common/ToggleChoice.svelte';
	import { durationPresets, type AppointmentFormModel } from '#lib/features/calendar/appointment-form.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import Clock from '@lucide/svelte/icons/clock';
	import Hourglass from '@lucide/svelte/icons/hourglass';
	import MapPin from '@lucide/svelte/icons/map-pin';
	import AppointmentRow from './AppointmentRow.svelte';

	/** When and where: date and times, a quick duration, and the arrival window and location once added. */
	let {
		form,
		canWrite,
		editLocation = $bindable(),
	}: { form: AppointmentFormModel; canWrite: boolean; editLocation: boolean } = $props();
	const workspace = useWorkspace();
	const minutes = (value: number) => workspace.t('ui.ws.calendar.minutes_short', { minutes: value });
</script>

<Field.Set class="min-w-0 gap-5">
	<Field.Legend class="sr-only">{workspace.t('ui.ws.calendar.time_place')}</Field.Legend>
	<AppointmentRow icon={Clock}>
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
					quiet: true,
				}}
				value={String(form.duration)}
				onchange={(value) => form.setDuration(Number(value))}
			/>
		{/if}
	</AppointmentRow>

	{#if form.value.kind === 'spitex' && form.windowEnabled}
		<AppointmentRow icon={Hourglass}>
			<div class="grid grid-cols-[1fr_1fr_auto] items-end gap-3">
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
				{#if canWrite}<Button
						variant="ghost"
						size="icon"
						aria-label={workspace.t('ui.ws.calendar.remove_window')}
						onclick={() => form.removeWindow()}
					>
						<X />
					</Button>{/if}
			</div>
		</AppointmentRow>
	{/if}

	{#if editLocation || form.value.location}
		<AppointmentRow icon={MapPin}>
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
					{#if canWrite}<Button
							variant="ghost"
							size="icon"
							aria-label={workspace.t('ui.ws.calendar.remove_location')}
							onclick={() => {
								form.setLocation('');
								editLocation = false;
							}}
						>
							<X />
						</Button>{/if}
				</div>
			</FormField>
		</AppointmentRow>
	{/if}
</Field.Set>
