<script lang="ts">
	import Clock from '@lucide/svelte/icons/clock';
	import { Badge } from '@clinks/ui/components/ui/badge';
	import { Input } from '@clinks/ui/components/ui/input';
	import ToggleChoice from '#lib/components/common/ToggleChoice.svelte';
	import { durationPresets, type AppointmentFormModel } from '#lib/features/calendar/appointment-form.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import AppointmentRow from './AppointmentRow.svelte';

	/** Date and times in one row, with the quick durations always below them. */
	let { form, canWrite }: { form: AppointmentFormModel; canWrite: boolean } = $props();
	const workspace = useWorkspace();
	const presets: readonly number[] = durationPresets;
	const minutes = (value: number) => workspace.t('ui.ws.calendar.minutes_short', { minutes: value });
</script>

<AppointmentRow icon={Clock}>
	<div class="grid gap-1.5" role="group" aria-labelledby="a-when-label">
		<div class="flex items-center justify-between gap-2">
			<span id="a-when-label" class="text-muted-foreground text-xs font-medium">
				{workspace.t('ui.ws.calendar.date_time')}
			</span>
			<!-- A duration the quick picks below already show is not repeated here. -->
			{#if form.duration > 0 && !(canWrite && presets.includes(form.duration))}<Badge
					variant="secondary"
					class="tabular-nums"
				>
					{minutes(form.duration)}
				</Badge>{/if}
		</div>
		<div
			class="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto_minmax(0,1fr)]"
		>
			<Input
				id="a-date"
				type="date"
				class="col-span-3 sm:col-span-1"
				aria-label={workspace.t('ui.ws.calendar.date')}
				bind:value={form.value.date}
			/>
			<Input
				id="a-start"
				type="time"
				step="300"
				class="tabular-nums"
				aria-label={workspace.t('ui.from')}
				value={form.value.startTime}
				onchange={(event) => form.setStart(event.currentTarget.value)}
			/>
			<span class="text-muted-foreground text-xs" aria-hidden="true">–</span>
			<Input
				id="a-end"
				type="time"
				step="300"
				class="tabular-nums"
				aria-label={workspace.t('ui.to')}
				aria-invalid={!!form.fields.end}
				aria-describedby={form.fields.end ? 'a-end-error' : undefined}
				bind:value={form.value.endTime}
			/>
		</div>
		{#if form.fields.end}<p id="a-end-error" class="text-destructive text-xs" aria-live="polite">
				{form.fields.end}
			</p>{/if}
		{#if canWrite}
			<div class="pt-0.5">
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
			</div>
		{/if}
	</div>
</AppointmentRow>
