<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import { canPlanNeed, canPlanVisit, defaultClientStatus, type ClientStatus } from '@clinks/domain/client-status';
	import { addDays, today } from '@clinks/domain/dates';
	import SwitchRow from '#lib/components/common/SwitchRow.svelte';
	import ToggleChoice from '#lib/components/common/ToggleChoice.svelte';
	import { openVisit, visitClock, visitPeriod, visitPlan } from '#lib/features/spitex/visit-plan';
	import { maxVisitInterval, validVisitInterval, visitNeedDays } from '@clinks/domain/visit-needs';
	import type { Appointment } from '@clinks/domain/appointments';
	import { minutesBetween } from '@clinks/domain/dates';
	import { untrack } from 'svelte';
	import type { PartyId } from '@clinks/domain/ids';
	import type { VisitNeed } from '@clinks/domain/care';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		partyId,
		needs,
		status = defaultClientStatus,
		embedded,
	}: {
		partyId: PartyId;
		needs: VisitNeed[];
		status?: ClientStatus;
		embedded?: { date: string; done: () => void; seed?: Appointment };
	} = $props();
	const workspace = useWorkspace();
	const zone = workspace.session.tenant?.timeZone ?? 'Europe/Zurich';
	const uid = $props.id();
	const canPlan = $derived(
		workspace.session.can('spitex.write') && workspace.session.can('calendar.write') && canPlanVisit(status),
	);
	const canRepeat = $derived(canPlan && canPlanNeed(status));
	const weekdays = [1, 2, 3, 4, 5, 6, 7];
	function dayLabel(day: number, weekday: 'short' | 'long' = 'short') {
		return workspace.i18n.format(new Date(2024, 0, day, 12), { weekday });
	}
	function rhythm(need: VisitNeed) {
		if (need.intervalDays)
			return need.intervalDays === 1
				? workspace.t('ui.ws.spitex.daily')
				: workspace.t('ui.ws.spitex.every_days', { count: need.intervalDays });
		const frequency =
			need.intervalWeeks && need.intervalWeeks > 1
				? workspace.t('ui.ws.spitex.every_weeks', { count: need.intervalWeeks })
				: workspace.t('ui.ws.spitex.weekly');
		return [frequency, need.weekdays.map((day) => dayLabel(day)).join(', ')].join(' · ');
	}

	import TourEditor from './TourEditor.svelte';
	let tour = $state(false);
	let editing = $state(untrack(() => !!embedded));
	let existing = $state.raw<VisitNeed | null>(null);
	let busy = $state(false);
	let intervalTouched = $state(false);
	let draft = $state(
		untrack(() => {
			const initial = visitPlan(null, embedded?.date ?? today());
			const seed = embedded?.seed;
			if (seed)
				Object.assign(initial, {
					title: seed.title,
					startTime: visitClock(zone).format(new Date(seed.start)),
					notes: seed.notes,
					durationMinutes: minutesBetween(seed.start, seed.end),
					repeat: true,
					from: seed.arrivalWindow?.from ?? '',
					to: seed.arrivalWindow?.to ?? '',
				});
			return initial;
		}),
	);
	const repeating = $derived(canRepeat && draft.repeat);
	const period = $derived(visitPeriod(draft));
	const intervalError = $derived(intervalTouched && !validVisitInterval(draft.interval));
	const dates = $derived(repeating ? visitNeedDays(period) : []);
	const count = $derived(dates.length);
	function toggleDay(day: number) {
		const selected = period.weekdays;
		draft.weekdays = selected.includes(day)
			? selected.filter((entry) => entry !== day)
			: [...selected, day].sort((a, b) => a - b);
	}
	function start(need: VisitNeed | null) {
		intervalTouched = false;
		existing = need;
		draft = visitPlan(need, today());
		editing = true;
	}
	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (busy || !canPlan || (existing && !canRepeat) || (repeating && !count)) return;
		const { title, notes, startTime, durationMinutes, startsOn, from, to } = draft;
		const details = {
			title: title.trim(),
			notes,
			partyId,
			startTime,
			durationMinutes,
			arrivalWindow: from && to ? { from, to } : null,
		};
		busy = true;
		try {
			const saved = await workspace.run(
				async () => {
					if (!repeating) return workspace.api.appointments.create(openVisit(details, startsOn, null, zone));
					const fields = { ...details, service: existing?.service ?? null, ...$state.snapshot(period) };
					return existing
						? workspace.api.visitNeeds.update(existing.id, existing.revision, fields)
						: workspace.api.visitNeeds.create(fields);
				},
				{ success: 'ui.ws.calendar.saved' },
			);
			if (saved) {
				editing = false;
				embedded?.done();
			}
		} finally {
			busy = false;
		}
	}
</script>

{#if tour}<TourEditor {partyId} from={today()} source={{ needs }} close={() => (tour = false)} />{/if}
<section class="bg-card min-w-0 space-y-3 rounded-xl border p-3" aria-labelledby="visit-needs-title">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<h2 id="visit-needs-title" class="font-heading font-medium">{workspace.t('ui.ws.spitex.planning')}</h2>
		{#if canRepeat && !editing && needs.some((n) => n.endsOn >= today())}
			<Button size="sm" variant="outline" onclick={() => (tour = true)}>{workspace.t('ui.ws.tour.plan')}</Button>
		{/if}
		{#if canPlan && !editing}<Button size="sm" variant="outline" onclick={() => start(null)}>
				{workspace.t('ui.ws.spitex.create_need')}
			</Button>{/if}
	</div>
	{#if !canPlanVisit(status)}
		<p class="text-muted-foreground text-sm" role="status">
			{workspace.t('ui.ws.client_status.no_visits', {
				status: workspace.t(`ui.ws.client_status.${status}`),
			})}
		</p>
	{/if}
	{#each editing && embedded ? [] : needs as need (need.id)}
		<div class="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
			<div class="min-w-0 [overflow-wrap:anywhere]">
				<b>{need.title}</b>
				<p class="text-muted-foreground text-sm">
					{rhythm(need)} · {need.durationOnly ? workspace.t('ui.ws.tour.flex') : need.startTime}
					· {need.durationMinutes} min · {workspace.t('ui.ws.spitex.through', {
						date: workspace.i18n.date(need.endsOn),
					})}
				</p>
			</div>
			{#if canRepeat && !editing}<Button size="sm" variant="ghost" onclick={() => start(need)}>
					{workspace.t('ui.ws.spitex.continue_need')}
				</Button>{/if}
		</div>
	{/each}
	{#if editing && canPlan && (!existing || canRepeat)}
		<form aria-labelledby="visit-needs-title" class="grid min-w-0 gap-3 text-sm" onsubmit={save}>
			<label class="grid gap-1">
				{workspace.t('ui.ws.spitex.activity')}<Input required maxlength={200} bind:value={draft.title} />
			</label>
			<div class="grid min-w-0 gap-3 min-[370px]:grid-cols-2 sm:grid-cols-3">
				<label class="grid min-w-0 gap-1 min-[370px]:col-span-2 sm:col-span-1">
					{workspace.t(repeating ? 'ui.ws.spitex.starts_on' : 'ui.ws.calendar.date')}
					<Input
						type="date"
						required
						min={existing ? addDays(existing.endsOn, 1) : undefined}
						bind:value={draft.startsOn}
					/>
				</label>

				{#if existing?.durationOnly}
					<p>{workspace.t('ui.ws.tour.flex')}</p>
				{:else}
					<label class="grid min-w-0 gap-1">
						{workspace.t('ui.ws.spitex.time')}<Input required type="time" bind:value={draft.startTime} />
					</label>
				{/if}
				<label class="grid min-w-0 gap-1">
					{workspace.t('ui.ws.spitex.duration')}<Input
						required
						type="number"
						min={1}
						max={1440}
						bind:value={draft.durationMinutes}
					/>
				</label>
			</div>

			{#snippet recurrence()}
				<div class="grid min-w-0 gap-3 py-1">
					<div class="flex min-w-0 flex-wrap items-start gap-x-6 gap-y-3">
						<div class="grid min-w-0 gap-1">
							<label for="{uid}-interval">{workspace.t('ui.ws.spitex.interval')}</label>
							<div class="flex flex-wrap items-center gap-2">
								<Input
									id="{uid}-interval"
									class="h-9 w-20"
									type="number"
									inputmode="numeric"
									required
									min={1}
									step={1}
									max={maxVisitInterval}
									aria-invalid={intervalError}
									aria-describedby={intervalError ? uid + '-error' : undefined}
									onblur={() => (intervalTouched = true)}
									oninput={() => (intervalTouched = false)}
									bind:value={draft.interval}
								/>
								<ToggleChoice
									choice={{
										id: uid + '-unit',
										label: workspace.t('ui.ws.spitex.unit'),
										quiet: true,
										look: 'segmented',
										options: [
											{
												value: 'days',
												label: workspace.t(draft.interval === 1 ? 'ui.ws.calendar.view_day' : 'ui.ws.spitex.unit_days'),
											},
											{
												value: 'weeks',
												label: workspace.t(
													draft.interval === 1 ? 'ui.ws.calendar.view_week' : 'ui.ws.spitex.unit_weeks',
												),
											},
										],
									}}
									value={draft.weekly ? 'weeks' : 'days'}
									onchange={(value) => (draft.weekly = value === 'weeks')}
								/>
							</div>
							<p id="{uid}-error" class="text-destructive text-xs" role="alert">
								{#if intervalError}
									{workspace.t('ui.ws.spitex.interval_error', { max: workspace.i18n.number(maxVisitInterval) })}{/if}
							</p>
						</div>
						{#if draft.weekly}
							<fieldset class="w-full max-w-[17.25rem] min-w-0">
								<legend class="mb-1">{workspace.t('ui.ws.spitex.days')}</legend>
								<div class="grid grid-cols-7 gap-0.5 min-[370px]:gap-1">
									{#each weekdays as day (day)}
										{@const selected = period.weekdays.includes(day)}
										<Button
											type="button"
											size="icon-lg"
											variant={selected ? 'default' : 'outline'}
											class="w-full min-w-0 rounded-full text-xs"
											aria-label={dayLabel(day, 'long')}
											aria-pressed={selected}
											onclick={() => toggleDay(day)}
										>
											{dayLabel(day)}
										</Button>
									{/each}
								</div>
							</fieldset>
						{/if}
						<label class="grid min-w-0 gap-1">
							{workspace.t('ui.ws.spitex.ends_on')}
							<Input
								type="date"
								class="h-9"
								required
								min={draft.startsOn}
								max={draft.startsOn ? addDays(draft.startsOn, 92) : undefined}
								bind:value={() => period.endsOn, (end) => (draft.endsOn = end)}
							/>
							<span class="text-muted-foreground text-xs">{workspace.t('ui.ws.spitex.period_limit')}</span>
						</label>
					</div>
					<div
						role="status"
						class="grid grid-cols-2 items-baseline gap-x-3 gap-y-1 text-sm min-[370px]:flex min-[370px]:flex-wrap"
					>
						{#if count}
							<span class="text-muted-foreground col-span-2 basis-full sm:basis-auto">
								{workspace.t('ui.ws.spitex.preview_dates')}
							</span>
							{#each dates.slice(0, 4) as date (date)}
								<time datetime={date} class="whitespace-nowrap tabular-nums">
									{workspace.i18n.format(date, { weekday: 'short', day: '2-digit', month: '2-digit' })}
								</time>
							{/each}
						{:else if validVisitInterval(draft.interval) && draft.startsOn && period.endsOn >= draft.startsOn && period.endsOn <= addDays(draft.startsOn, 92)}
							<span class="text-destructive col-span-2">{workspace.t('ui.ws.spitex.no_dates')}</span>
						{/if}
					</div>
				</div>
			{/snippet}

			{#if existing}
				{@render recurrence()}
			{:else if canRepeat}
				<SwitchRow label={workspace.t('ui.ws.spitex.repeat')} bind:checked={draft.repeat}>
					{@render recurrence()}
				</SwitchRow>
			{/if}
			<details class="min-w-0" open={!!(existing?.notes || existing?.arrivalWindow)}>
				<summary class="text-muted-foreground hover:text-foreground cursor-pointer py-2">
					{workspace.t('ui.ws.spitex.more_details')}
				</summary>
				<div class="grid gap-3 py-2 sm:grid-cols-2">
					<label class="grid gap-1 sm:col-span-2">
						{workspace.t('ui.ws.field.notes')}<Textarea maxlength={4000} bind:value={draft.notes} />
					</label>
					{#if !existing?.durationOnly}<label class="grid min-w-0 gap-1">
							{workspace.t('ui.ws.spitex.window_from')}<Input
								type="time"
								max={draft.startTime}
								required={!!draft.to}
								bind:value={draft.from}
							/>
						</label>
						<label class="grid min-w-0 gap-1">
							{workspace.t('ui.ws.spitex.window_to')}<Input
								type="time"
								min={draft.startTime}
								required={!!draft.from}
								bind:value={draft.to}
							/>
						</label>{/if}
				</div>
			</details>
			<div class="flex flex-wrap gap-2">
				<Button type="submit" disabled={busy || (repeating && !count) || !draft.title.trim()}>
					{!repeating
						? workspace.t('ui.ws.spitex.create_once')
						: !count
							? workspace.t('ui.ws.spitex.create_need')
							: count === 1
								? workspace.t('ui.ws.spitex.plan_one')
								: workspace.t('ui.ws.spitex.plan_count', { count })}
				</Button>
				<Button
					type="button"
					variant="ghost"
					disabled={busy}
					onclick={() => {
						editing = false;
						embedded?.done();
					}}
				>
					{workspace.t('ui.ws.cancel')}
				</Button>
			</div>
		</form>
	{/if}
</section>
