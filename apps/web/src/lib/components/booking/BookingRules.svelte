<script lang="ts">
	import SwitchRow from '#lib/components/common/SwitchRow.svelte';
	import type { BookingSettingsInput } from '@clinks/contracts/booking-admin';
	import { bookingCantons } from '@clinks/contracts/booking-admin';
	import * as InputGroup from '@clinks/ui/components/ui/input-group';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import SettingsCard from '@clinks/ui/kit/SettingsCard.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** When patients may book: the binding mode, the time grid, notice and horizon, and the canton's holidays. */
	let { form = $bindable() }: { form: BookingSettingsInput } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();

	const noticeUnits = { minutes: 1, hours: 60, days: 1440 } as const;
	type NoticeUnit = keyof typeof noticeUnits;
	const unitLabels = {
		minutes: 'ui.ws.booking.unit.minutes',
		hours: 'ui.ws.booking.unit.hours',
		days: 'ui.ws.booking.unit.days',
	} as const satisfies Record<NoticeUnit, string>;
	const modeLabels = {
		instant: 'ui.ws.booking.mode.instant',
		manual: 'ui.ws.booking.mode.manual',
	} as const satisfies Record<BookingSettingsInput['approvalMode'], string>;
	const steps = [5, 10, 15, 20, 30, 60] as const;
	const noticeMax = 43200;

	// The notice is kept in minutes; it reads in the largest unit that divides it evenly.
	function unitOf(minutes: number): NoticeUnit {
		if (minutes > 0 && minutes % noticeUnits.days === 0) return 'days';
		if (minutes > 0 && minutes % noticeUnits.hours === 0) return 'hours';
		return 'minutes';
	}
	let unit = $state<NoticeUnit>(unitOf(form.minNoticeMinutes));
	const notice = $derived(form.minNoticeMinutes / noticeUnits[unit]);

	function setNotice(value: number) {
		form.minNoticeMinutes = Math.min(noticeMax, Math.max(0, Math.round(value * noticeUnits[unit])));
	}
	function setUnit(next: string) {
		const value = notice;
		unit = next === 'days' || next === 'hours' ? next : 'minutes';
		setNotice(value);
	}

	const summary = $derived(
		workspace.t('ui.ws.booking.rule_summary', {
			notice: `${Number(notice.toFixed(2))} ${workspace.t(unitLabels[unit])}`,
			horizon: form.maxHorizonDays,
			step: form.slotStepMinutes,
			mode: workspace.t(modeLabels[form.approvalMode]),
			cutoff: form.cancellationCutoffHours,
		}),
	);
</script>

{#snippet suffixed(
	field: 'maxHorizonDays' | 'cancellationCutoffHours' | 'maxOpenBookingsPerEmail',
	label: string,
	suffix: string,
	range: [number, number],
)}
	<FormField id="{uid}-{field}" {label}>
		<InputGroup.Root class="pointer-coarse:h-10">
			<InputGroup.Input
				class="h-full"
				id="{uid}-{field}"
				type="number"
				inputmode="numeric"
				required
				min={range[0]}
				max={range[1]}
				bind:value={form[field]}
			/>
			<InputGroup.Addon align="inline-end"><InputGroup.Text>{suffix}</InputGroup.Text></InputGroup.Addon>
		</InputGroup.Root>
	</FormField>
{/snippet}

<SettingsCard
	card={{ title: workspace.t('ui.ws.booking.group.flow'), description: workspace.t('ui.ws.booking.group.flow_hint') }}
>
	<div class="grid gap-4">
		<FormField id="{uid}-approval" label={workspace.t('ui.ws.booking.approval_mode')} class="sm:max-w-sm">
			<Choice
				field={{ id: `${uid}-approval` }}
				value={form.approvalMode}
				options={[
					{ value: 'instant', label: workspace.t('ui.ws.booking.instant') },
					{ value: 'manual', label: workspace.t('ui.ws.booking.manual') },
				]}
				onchange={(value) => (form.approvalMode = value === 'manual' ? 'manual' : 'instant')}
			/>
		</FormField>
		<div class="grid gap-3 @lg:grid-cols-2 @3xl:grid-cols-3">
			<FormField id="{uid}-step" label={workspace.t('ui.ws.booking.slot_step_minutes')}>
				<Choice
					field={{ id: `${uid}-step` }}
					value={String(form.slotStepMinutes)}
					options={steps.map((minutes) => ({
						value: String(minutes),
						label: `${minutes} ${workspace.t('ui.ws.booking.minutes')}`,
					}))}
					onchange={(value) => (form.slotStepMinutes = steps.find((minutes) => String(minutes) === value) ?? 15)}
				/>
			</FormField>
			<FormField id="{uid}-notice" label={workspace.t('ui.ws.booking.min_notice_minutes')}>
				<InputGroup.Root class="pointer-coarse:h-10">
					<InputGroup.Input
						class="h-full"
						id="{uid}-notice"
						type="number"
						inputmode="numeric"
						required
						min={0}
						max={noticeMax / noticeUnits[unit]}
						value={notice}
						oninput={(event) => setNotice(event.currentTarget.valueAsNumber || 0)}
					/>
					<InputGroup.Addon align="inline-end" class="py-0 pr-0 has-[>button]:mr-0">
						<Choice
							value={unit}
							field={{
								label: workspace.t('ui.ws.booking.notice_unit'),
								class: 'w-28 border-0 bg-transparent shadow-none dark:bg-transparent',
							}}
							options={(Object.keys(noticeUnits) as NoticeUnit[]).map((key) => ({
								value: key,
								label: workspace.t(unitLabels[key]),
							}))}
							onchange={setUnit}
						/>
					</InputGroup.Addon>
				</InputGroup.Root>
			</FormField>
			{@render suffixed(
				'maxHorizonDays',
				workspace.t('ui.ws.booking.max_horizon_days'),
				workspace.t('ui.ws.booking.unit.days'),
				[1, 365],
			)}
			{@render suffixed(
				'cancellationCutoffHours',
				workspace.t('ui.ws.booking.cancellation_cutoff_hours'),
				workspace.t('ui.ws.booking.unit.hours'),
				[0, 168],
			)}
			{@render suffixed(
				'maxOpenBookingsPerEmail',
				workspace.t('ui.ws.booking.max_open_bookings_per_email'),
				workspace.t('ui.ws.booking.unit.bookings'),
				[1, 30],
			)}
		</div>
		<p class="bg-muted/50 flex items-start gap-2 rounded-lg border p-3 text-sm leading-relaxed" aria-live="polite">
			<CircleCheck class="text-primary mt-0.5 size-4 shrink-0" aria-hidden="true" />
			{summary}
		</p>

		<fieldset class="grid min-w-0 gap-3 border-t pt-4">
			<legend class="float-left mb-1 pe-2 text-sm font-semibold">
				{workspace.t('ui.ws.booking.group.holidays')}
			</legend>
			<div class="grid items-end gap-3 @lg:grid-cols-2">
				<FormField id="{uid}-canton" label={workspace.t('ui.ws.booking.canton')}>
					<Choice
						field={{ id: `${uid}-canton`, placeholder: workspace.t('ui.ws.booking.canton_choose') }}
						value={form.canton ?? ''}
						options={bookingCantons.map((code) => ({ value: code, label: code }))}
						onchange={(value) => {
							form.canton = bookingCantons.find((code) => code === value) ?? null;
							if (!form.canton) form.autoBlockCantonHolidays = false;
						}}
					/>
				</FormField>
				<div class="grid gap-1">
					<SwitchRow
						label={workspace.t('ui.ws.booking.auto_block')}
						checked={form.autoBlockCantonHolidays}
						disabled={!form.canton}
						aria-describedby={form.canton ? undefined : `${uid}-holidays-hint`}
						onCheckedChange={(on) => (form.autoBlockCantonHolidays = on)}
					/>
					{#if !form.canton}<p id="{uid}-holidays-hint" class="text-xs text-amber-700 dark:text-amber-400">
							{workspace.t('ui.ws.booking.holidays_need_canton')}
						</p>{/if}
				</div>
			</div>
		</fieldset>
	</div>
</SettingsCard>
