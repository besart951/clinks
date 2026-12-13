<script lang="ts">
	import Clock from '@lucide/svelte/icons/clock';
	import { Badge } from '@clinks/ui/components/ui/badge';
	import { Input } from '@clinks/ui/components/ui/input';
	import ToggleChoice from '#lib/components/common/ToggleChoice.svelte';
	import { durationPresets, type AppointmentFormModel } from '#lib/features/calendar/appointment-form.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import AppointmentRow from './AppointmentRow.svelte';

	/** Time fields stack when the native time, AM/PM and picker icon cannot fit side by side. */
	let { form }: { form: AppointmentFormModel } = $props();
	const workspace = useWorkspace();
	const presets: readonly number[] = durationPresets;
	const minutes = (value: number) => workspace.t('ui.ws.calendar.minutes_short', { minutes: value });
</script>

<AppointmentRow icon={Clock}>
	<div class="@container grid min-w-0 grid-cols-1 gap-1.5" role="group" aria-labelledby="a-when-label">
		<div class="flex items-center justify-between gap-2">
			<span id="a-when-label" class="sr-only">
				{workspace.t('ui.ws.calendar.date_time')}
			</span>
			<!-- Native inputs use the device format. Name the selected month in the workspace language. -->
			<span class="text-sm font-medium tabular-nums" aria-live="polite">
				{#if form.value.date}
					{workspace.i18n.format(form.value.date, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}
				{:else}
					{workspace.t('ui.ws.calendar.date_time')}
				{/if}
				{#if form.value.startTime && form.value.endTime}
					<span class="whitespace-nowrap">{form.value.startTime}–{form.value.endTime}</span>
				{/if}
			</span>
			<!-- A duration the quick picks below already show is not repeated here. -->
			{#if form.duration > 0 && !presets.includes(form.duration)}<Badge variant="secondary" class="tabular-nums">
					{minutes(form.duration)}
				</Badge>{/if}
		</div>
		<div
			class="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-1.5 @xs:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] @[27rem]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto_minmax(0,1fr)]"
		>
			<Input
				id="a-date"
				type="date"
				class="col-span-2 @xs:col-span-3 @[27rem]:col-span-1"
				aria-label={workspace.t('ui.ws.calendar.date')}
				bind:value={form.value.date}
			/>
			<label for="a-start" class="text-muted-foreground text-xs @xs:sr-only">{workspace.t('ui.from')}</label>
			<Input
				id="a-start"
				type="time"
				step="300"
				class="px-1 tabular-nums sm:px-2"
				value={form.value.startTime}
				onchange={(event) => form.setStart(event.currentTarget.value)}
			/>
			<span class="text-muted-foreground hidden text-xs @xs:inline" aria-hidden="true">–</span>
			<label for="a-end" class="text-muted-foreground text-xs @xs:sr-only">{workspace.t('ui.to')}</label>
			<Input
				id="a-end"
				type="time"
				step="300"
				class="px-1 tabular-nums sm:px-2"
				aria-invalid={!!form.fields.end}
				aria-describedby={form.fields.end ? 'a-end-error' : undefined}
				bind:value={form.value.endTime}
			/>
		</div>
		{#if form.fields.end}<p id="a-end-error" class="text-destructive text-xs" aria-live="polite">
				{form.fields.end}
			</p>{/if}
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
	</div>
</AppointmentRow>
