<script lang="ts">
	import type { Treatment } from '@clinks/contracts/tour';
	import { spitexServices } from '@clinks/domain/appointments';
	import { addDays, isoWeekday, minutesToTime, timeToMinutes } from '@clinks/domain/dates';
	import { visitFrequency, visitIntervalUnits } from '#lib/features/spitex/visit-plan';
	import { normalized } from '#lib/features/spitex/treatment';
	import { visitNeedDays } from '@clinks/domain/visit-needs';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import Choice from '../common/Choice.svelte';
	import SwitchRow from '../common/SwitchRow.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	let { v = $bindable(), single, from }: { v: Treatment; single: boolean; from: string } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	let titleTouched = $state(false);
	const missingTitle = $derived(titleTouched && !v.title.trim());
	const endTime = $derived(
		v.durationOnly || !v.startTime || !v.durationMinutes
			? ''
			: minutesToTime((timeToMinutes(v.startTime) + v.durationMinutes) % 1440),
	);
	function start(value: string) {
		v.durationOnly = !value;
		v.startTime = value || '12:00';
		if (!value) v.arrivalWindow = null;
		else if (v.arrivalWindow && (value < v.arrivalWindow.from || value > v.arrivalWindow.to))
			v.arrivalWindow = { from: value, to: value };
	}
	function end(value: string) {
		if (!value) return;
		const duration = timeToMinutes(value) - timeToMinutes(v.startTime);
		v.durationMinutes = duration > 0 ? duration : 1440 + duration;
	}
	const dates = $derived(visitNeedDays(normalized(v)));
	function changeEnd(end: string) {
		if (v.intervalDays === null) v.weeklyPlan = { ...v.weeklyPlan, until: end || null };
		else v.endsOn = end;
	}
	function toggle(day: number) {
		v.weekdays = v.weekdays.includes(day) ? v.weekdays.filter((d) => d !== day) : [...v.weekdays, day].sort();
	}
	function unit(value: string) {
		const daily = value === 'days';
		v.intervalDays = daily ? 1 : null;
		v.intervalWeeks = daily ? null : 1;
		v.weekdays = daily ? [] : [isoWeekday(v.startsOn || from)];
		if (!daily) v.weeklyPlan = { until: null };
		if (daily && v.weeklyPlan) {
			v.endsOn = v.weeklyPlan.until ?? addDays(v.startsOn || from, 27);
			v.weeklyPlan = null;
		}
	}
</script>

<div class="grid min-w-0 grid-cols-1 gap-3 text-sm @min-[19rem]/treatment:grid-cols-2">
	<label class="col-span-full grid gap-1">
		{workspace.t('ui.ws.spitex.activity')}<Input
			required
			maxlength={200}
			bind:value={v.title}
			onblur={() => (titleTouched = true)}
			aria-invalid={missingTitle}
			aria-describedby={missingTitle ? uid + '-title' : undefined}
		/>
	</label>
	{#if missingTitle}
		<p id="{uid}-title" role="alert" class="text-destructive col-span-full text-sm">
			{workspace.t('ui.ws.validation.required')}
		</p>
	{/if}
	<div class="col-span-full grid gap-1">
		<label for={uid}>{workspace.t('ui.ws.calendar.service')}</label>
		<Choice
			field={{ id: uid }}
			value={v.service ?? 'none'}
			options={[
				{ value: 'none', label: workspace.t('ui.ws.tour.none') },
				...spitexServices.map((value) => ({ value, label: workspace.t(`ui.ws.spitex.service.${value}`) })),
			]}
			onchange={(key) => (v.service = spitexServices.find((x) => x === key) ?? null)}
		/>
	</div>
	{#if !single}
		<label class="grid min-w-0 gap-1">
			{workspace.t('ui.ws.spitex.starts_on')}<Input type="date" min={from} required bind:value={v.startsOn} />
		</label>
		<label class="grid min-w-0 gap-1">
			{workspace.t(v.intervalDays === null ? 'ui.ws.weekplan.until' : 'ui.ws.spitex.ends_on')}
			<Input
				type="date"
				min={v.startsOn}
				max={v.intervalDays && v.startsOn ? addDays(v.startsOn, 92) : undefined}
				required={!!v.intervalDays}
				value={v.weeklyPlan ? (v.weeklyPlan.until ?? '') : v.endsOn}
				oninput={(event) => changeEnd(event.currentTarget.value)}
			/>
		</label>
		<label class="grid gap-1">
			{workspace.t('ui.ws.spitex.interval')}
			{#if v.intervalDays !== null}<Input
					type="number"
					min={1}
					max={32767}
					required
					bind:value={v.intervalDays}
				/>{:else}<Input type="number" min={1} max={32767} required bind:value={v.intervalWeeks} />{/if}
		</label>
		<div class="grid gap-1">
			<label for="{uid}-unit">{workspace.t('ui.ws.spitex.unit')}</label><Choice
				field={{ id: `${uid}-unit` }}
				value={v.intervalDays !== null ? 'days' : 'weeks'}
				options={visitIntervalUnits(workspace, v.intervalDays ?? v.intervalWeeks ?? 1)}
				onchange={unit}
			/>
		</div>
		{#if v.intervalDays === null}
			<fieldset class="col-span-full">
				<legend class="mb-1">{workspace.t('ui.ws.tour.transfer')}</legend>
				<div class="grid grid-cols-7 gap-1">
					{#each [1, 2, 3, 4, 5, 6, 7] as day (day)}
						<Button
							type="button"
							class="min-w-0 px-0 pointer-coarse:min-h-11"
							aria-pressed={v.weekdays.includes(day)}
							variant={v.weekdays.includes(day) ? 'default' : 'outline'}
							onclick={() => toggle(day)}
						>
							{workspace.i18n.format(new Date(2024, 0, day, 12), { weekday: 'short' })}
						</Button>
					{/each}
				</div>
			</fieldset>
		{/if}
		<p class="col-span-full text-xs {dates.length ? 'text-muted-foreground' : 'text-destructive'}">
			{dates.length
				? workspace.t('ui.ws.spitex.plan_count', { count: dates.length })
				: workspace.t('ui.ws.spitex.no_dates')} · {#if v.weeklyPlan}{visitFrequency(
					workspace,
					'weeks',
					v.intervalWeeks ?? 1,
				)} · {v.weeklyPlan.until ? workspace.i18n.date(v.weeklyPlan.until) : workspace.t('ui.ws.weekplan.indefinite')} · {workspace.t(
					'ui.ws.tour.horizon',
					{ date: v.startsOn ? workspace.i18n.date(normalized(v).endsOn) : '' },
				)}{:else}{workspace.t('ui.ws.spitex.period_limit')}{/if}
		</p>
	{/if}
	<label class="grid min-w-0 content-end gap-1">
		{workspace.t('ui.ws.tour.wish')}<Input
			type="time"
			value={v.durationOnly ? '' : v.startTime}
			oninput={(e) => start(e.currentTarget.value)}
		/>
	</label>
	<label class="grid min-w-0 content-end gap-1">
		{workspace.t('ui.ws.tour.finish')}<Input
			type="time"
			disabled={v.durationOnly}
			required={!v.durationOnly}
			value={endTime}
			oninput={(e) => end(e.currentTarget.value)}
		/>
	</label>
	<label class="col-span-full grid min-w-0 gap-1">
		{workspace.t('ui.ws.spitex.duration')}<Input
			required
			type="number"
			min={1}
			max={1440}
			bind:value={v.durationMinutes}
		/>
	</label>
	{#if !v.durationOnly}
		<div class="col-span-full">
			<SwitchRow
				label={workspace.t('ui.ws.tour.window')}
				checked={!!v.arrivalWindow}
				onCheckedChange={(on) => (v.arrivalWindow = on ? { from: v.startTime, to: v.startTime } : null)}
			/>
		</div>
	{/if}
	{#if v.arrivalWindow}
		<label class="grid min-w-0 gap-1">
			{workspace.t('ui.ws.spitex.window_from')}<Input
				type="time"
				max={v.startTime}
				required
				bind:value={v.arrivalWindow.from}
			/>
		</label>
		<label class="grid min-w-0 gap-1">
			{workspace.t('ui.ws.spitex.window_to')}<Input
				type="time"
				min={v.startTime}
				required
				bind:value={v.arrivalWindow.to}
			/>
		</label>
	{/if}
	<label class="col-span-full grid gap-1">
		{workspace.t('ui.ws.field.notes')}<Textarea rows={2} maxlength={4000} bind:value={v.notes} />
	</label>
</div>
