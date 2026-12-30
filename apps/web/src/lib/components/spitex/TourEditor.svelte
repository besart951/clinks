<script lang="ts">
	import { untrack, tick } from 'svelte';
	import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
	import { confirmDiscard, type ConfirmRequest } from '#lib/state/confirmation';
	import type { Appointment } from '@clinks/domain/appointments';
	import type { VisitNeed } from '@clinks/domain/care';
	import { planCommand, type PlanResult } from '@clinks/contracts/tour';
	import { actionBar } from '@clinks/ui/kit/action-bar';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { newTreatment, changed, type TreatmentRow } from '#lib/features/spitex/treatment';
	import { draftChanges } from '#lib/features/spitex/treatment-changes';
	import { draftWeek, visibleRows, totalsByDay } from '#lib/features/spitex/treatment-week';
	import { workHours, visitCount } from '#lib/features/spitex/load';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import TreatmentFields from './TreatmentFields.svelte';
	import { calendarDateIn } from '@clinks/domain/zoned-day';
	import { selectable } from '@clinks/domain/tour-slots';
	import { isoWeekday, minutesBetween } from '@clinks/domain/dates';
	let {
		partyId,
		from: anchor,
		source,
		close,
	}: {
		partyId: string;
		from: string;
		source: {
			today?: string;
			canRepeat?: boolean;
			needs: VisitNeed[];
			visits?: Appointment[];
			name?: string;
			focusId?: string;
			staff?: Person[];
			/** Loads the saved plan before the sheet closes, so opening it again starts from it. */
			reload?: () => Promise<void>;
		};
		close: () => void;
	} = $props();
	const workspace = useWorkspace();
	const zone = workspace.session.tenant?.timeZone ?? 'Europe/Zurich';
	const clock = new Intl.DateTimeFormat('en-GB', {
		timeZone: zone,
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
	});
	let from = $state(untrack(() => anchor));
	const today = $derived(source.today ?? anchor);
	const initial = untrack(() => ({
		needs: $state.snapshot(source.needs),
		visits: source.visits ? $state.snapshot(source.visits) : undefined,
	}));
	let days = $state(untrack(() => draftWeek(anchor, today, initial.needs, initial.visits, zone)));
	const draft = $derived(days.find((day) => day.date === from)!);
	const past = $derived(from < today);
	const locked = $derived(
		source.visits?.filter((v) => calendarDateIn(v.start, zone) === from && (past || !selectable(v))) ?? [],
	);
	const totals = $derived(totalsByDay(days, initial.visits ?? [], zone));
	function chooseDay(date: string) {
		if (busy) return;
		from = date;
		body.scrollTop = 0;
	}
	const scopes = ['one', 'week', 'weekday', 'future'] as const;
	const counts = ['updated', 'created', 'removed', 'protected'] as const;
	let busy = $state(false);
	let review = $state.raw<PlanResult | null>(null);
	let body: HTMLDivElement;
	let confirmation = $state.raw<ConfirmRequest | null>(null);
	let error = $state('');
	function requestClose() {
		if (busy) return;
		if (changes.length) confirmation = confirmDiscard(workspace, close);
		else close();
	}
	function focusVisit(event: Event) {
		if (!source.focusId) return;
		const field = body?.querySelector<HTMLInputElement>('[data-visit-id="' + source.focusId + '"] input');
		if (field) {
			event.preventDefault();
			field.focus();
		}
	}
	const changes = $derived(draftChanges(days, initial.needs));
	const labels = $derived(
		days.flatMap((day) => day.rows.filter((r) => changed(day, r)).map((row) => ({ row, date: day.effective }))),
	);
	const conflicting = $derived(
		new Set(changes.map((c) => c.id)).size !== changes.length ||
			labels.some(({ row }) => row.scope === 'one' && changes.some((c) => !c.single && c.id === row.id)),
	);
	const cmd = $derived(planCommand.safeParse({ partyId, from: today, changes, token: review?.token ?? null }));
	async function add(copy?: TreatmentRow) {
		const row = newTreatment(draft.effective, copy ? $state.snapshot(copy.values) : undefined);
		if (copy) {
			Object.assign(row.values, {
				startsOn: draft.effective,
				intervalDays: null,
				intervalWeeks: 1,
				weekdays: [isoWeekday(draft.effective)],
				weeklyPlan: { until: null },
			});
		}
		draft.rows.push(row);
		await tick();
		body.querySelector<HTMLInputElement>('[data-visit-id="' + row.id + '"] input')?.focus();
	}
	function remove(row: TreatmentRow) {
		if (row.revision) {
			if (!row.removed && !row.single && !row.explicitScope) {
				row.scope = row.values.intervalDays === null && row.values.weekdays.length > 1 ? 'weekday' : 'future';
			}
			row.removed = !row.removed;
		} else if (row.values.weekdays.length > 1 && row.values.weekdays.includes(isoWeekday(draft.effective))) {
			row.values.weekdays = row.values.weekdays.filter((d) => d !== isoWeekday(draft.effective));
			const owner = days.find((d) => d.rows.includes(row));
			const target = days.find((d) => row.values.weekdays.includes(isoWeekday(d.date)));
			if (owner === draft && target) {
				owner.rows = owner.rows.filter((r) => r !== row);
				target.rows.push(row);
			}
		} else for (const day of days) day.rows = day.rows.filter((r) => r.id !== row.id);
	}
	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy || conflicting || !cmd.success) return;
		busy = true;
		error = '';
		const command = cmd.data;
		try {
			const result = await workspace.run(() => workspace.capacity.revise(command), {
				success: review ? 'ui.ws.calendar.saved' : undefined,
				onError: (message) => (error = message),
			});
			if (result && review) {
				await source.reload?.();
				close();
			} else {
				review = result;
				await tick();
				body.scrollTop = 0;
			}
		} finally {
			busy = false;
		}
	}
</script>

<Sheet.Root
	bind:open={
		() => true,
		(open) => {
			if (!open) requestClose();
		}
	}
>
	<Sheet.Content
		onOpenAutoFocus={focusVisit}
		class="w-full gap-0 data-[side=right]:sm:max-w-xl"
		closeLabel={workspace.t('ui.ws.close')}
	>
		<Sheet.Header class="border-b pe-12 [@media(max-height:480px)]:py-2">
			<Sheet.Title class="wrap-anywhere">
				{[workspace.t('ui.ws.tour.plan'), source.name].filter(Boolean).join(' · ')}
			</Sheet.Title>
			<Sheet.Description>
				{workspace.t('ui.ws.tour.from', {
					date: workspace.i18n.date(
						review
							? changes.reduce(
									(first, c) => (c.effectiveFrom && c.effectiveFrom < first ? c.effectiveFrom : first),
									changes[0]?.effectiveFrom ?? draft.effective,
								)
							: draft.effective,
					),
				})}
				<span class="whitespace-nowrap">({zone})</span>
			</Sheet.Description>
		</Sheet.Header>
		<form class="flex min-h-0 flex-1 flex-col" onsubmit={submit}>
			<div class="min-h-0 flex-1 space-y-4 overflow-y-auto p-4" bind:this={body} inert={busy}>
				{#if review}
					<h3 class="font-medium">{workspace.t('ui.ws.tour.preview')}</h3>
					<dl class="divide-y rounded-lg border px-3 text-sm">
						{#each counts as key (key)}
							<div class="flex justify-between gap-3 py-3">
								<dt>{workspace.t(`ui.ws.tour.${key}`)}</dt>
								<dd class="font-semibold tabular-nums">
									{review[key]}
								</dd>
							</div>
						{/each}
					</dl>
					{#if review.protectedVisits.length}
						<details class="rounded-lg border p-3 text-sm">
							<summary class="cursor-pointer font-medium">
								{workspace.t('ui.ws.tour.keep_details', { count: review.protectedVisits.length })}
							</summary>
							<ul class="mt-2 divide-y">
								{#each review.protectedVisits as visit (visit.id)}
									<li class="py-2 wrap-anywhere">
										{workspace.i18n.date(calendarDateIn(visit.start, zone))} · {clock.format(new Date(visit.start))} · {visit.title}
										{#if visit.assigneeId}
											· {source.staff?.find((s) => s.id === visit.assigneeId)?.name ??
												workspace.t('ui.ws.weekplan.assigned')}{/if}
									</li>
								{/each}
							</ul>
						</details>
					{/if}
					{#each labels as { row, date } (row.id + date)}
						<div class="grid gap-1 text-sm wrap-anywhere">
							<strong>
								{workspace.t(row.single ? 'ui.ws.tour.scope_one' : `ui.ws.tour.scope_${row.scope ?? 'future'}`)} · {workspace.i18n.date(
									row.revision ? date : row.values.startsOn,
								)}
							</strong>
							<p>
								{row.removed ? workspace.t('ui.ws.tour.removed') + ' · ' : ''}{row.values.title} · {row.values
									.durationOnly
									? workspace.t('ui.ws.tour.flex')
									: row.values.startTime} · {workspace.t('ui.ws.tour.minutes', { count: row.values.durationMinutes })}
							</p>
							{#if !row.removed && row.values.weeklyPlan && (!row.scope || row.scope === 'future')}
								<p>
									{row.values.weekdays
										.map((d) => workspace.i18n.format(new Date(2024, 0, d, 12), { weekday: 'short' }))
										.join(', ')} · {row.values.weeklyPlan.until
										? workspace.i18n.date(row.values.weeklyPlan.until)
										: workspace.t('ui.ws.weekplan.indefinite')}
								</p>
							{/if}
						</div>
					{/each}
					<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.tour.preview_period')}</p>
				{:else}
					{#if source.visits}
						<fieldset class="grid min-w-0 grid-cols-7 gap-1">
							<legend class="mb-2 text-sm font-medium">
								{workspace.t('ui.ws.tour.week')} · {workspace.i18n.date(days[0].date)} – {workspace.i18n.date(
									days[6].date,
								)}
							</legend>
							{#each days as day, i (day.date)}
								{@const date = day.date}
								<Button
									type="button"
									variant={from === date ? 'default' : 'outline'}
									class="h-auto min-w-0 flex-col gap-0 px-0 py-2 {day.rows.some((r) => changed(day, r))
										? 'ring-2 ring-primary/50'
										: ''}"
									aria-pressed={from === date}
									aria-label={workspace.i18n.format(date, { weekday: 'long', day: 'numeric', month: 'long' })}
									onclick={() => chooseDay(date)}
								>
									<span>{workspace.i18n.format(date, { weekday: 'short' })}</span>
									<span class="text-xs tabular-nums">{totals[i].count}</span>
								</Button>
							{/each}
						</fieldset>
						<div class="flex flex-wrap items-center justify-between gap-2 text-sm">
							<span class="font-medium tabular-nums">
								{visitCount(
									workspace,
									totals.reduce((n, d) => n + d.count, 0),
								)} · {workHours(totals.reduce((n, d) => n + d.minutes, 0))} h
							</span>
							{#if source.canRepeat !== false}<Button
									variant="outline"
									class="pointer-coarse:min-h-11"
									type="button"
									onclick={() => add()}
								>
									{workspace.t('ui.ws.tour.add')}
								</Button>{/if}
						</div>
						{#if past}<p role="status" class="text-muted-foreground text-sm">
								{workspace.t('ui.ws.tour.historical', { date: workspace.i18n.date(draft.effective) })}
							</p>{/if}
						{#each locked as visit (visit.id)}
							<div class="bg-muted grid gap-1 rounded-lg p-3 text-sm">
								<strong class="wrap-anywhere">{visit.title}</strong>
								{#if visit.assigneeId && visit.preferredTimes}
									<span class="text-muted-foreground">
										{workspace.t('ui.ws.tour.preferred', {
											from: clock.format(new Date(visit.preferredTimes.start)),
											to: clock.format(new Date(visit.preferredTimes.end)),
										})}
									</span>
								{/if}
								<span>
									{visit.durationOnly && !visit.assigneeId
										? workspace.t('ui.ws.tour.flex')
										: clock.format(new Date(visit.start))} · {workspace.t('ui.ws.tour.minutes', {
										count: minutesBetween(visit.start, visit.end),
									})} · {workspace.t('ui.ws.tour.locked')}
								</span>
							</div>
						{/each}
					{/if}
					{#key from}
						{#each visibleRows(days, draft) as row, i (row.id)}
							<article
								data-visit-id={row.occurrence?.id ?? row.id}
								class="@container/treatment grid min-w-0 gap-3 rounded-lg border p-3"
							>
								<div class="flex flex-wrap items-center gap-2">
									<h3 class="me-auto font-medium wrap-anywhere">
										{row.removed
											? row.values.title
											: workspace.t(row.single ? 'ui.ws.tour.single' : 'ui.ws.tour.series', { count: i + 1 })}
									</h3>
									{#if !row.removed && source.canRepeat !== false}<Button
											type="button"
											variant="outline"
											size="sm"
											class="pointer-coarse:min-h-11"
											onclick={() => add(row)}
										>
											{workspace.t('ui.ws.tour.copy')}
										</Button>{/if}
									<Button
										type="button"
										variant="ghost"
										size="sm"
										class="pointer-coarse:min-h-11"
										onclick={() => remove(row)}
									>
										{workspace.t(row.removed ? 'ui.ws.undo' : 'ui.ws.tour.remove')}
									</Button>
								</div>
								{#if !row.single && row.revision && source.visits}
									<fieldset class="flex min-w-0 flex-wrap gap-1">
										<legend class="mb-1 text-sm font-medium">{workspace.t('ui.ws.tour.scope')}</legend>
										{#each scopes.filter((mode) => (mode !== 'one' || row.occurrence) && (mode !== 'weekday' || !row.values.intervalDays)) as mode (mode)}
											<Button
												type="button"
												variant={row.scope === mode ? 'default' : 'outline'}
												size="sm"
												class="pointer-coarse:min-h-12"
												aria-pressed={row.scope === mode}
												onclick={() => {
													row.scope = mode;
													row.explicitScope = true;
												}}
											>
												{workspace.t(`ui.ws.tour.scope_${mode}`)}
											</Button>
										{/each}
									</fieldset>
								{/if}
								{#if !row.removed}<TreatmentFields
										bind:v={row.values}
										single={row.single || (!!row.scope && row.scope !== 'future')}
										from={row.revision ? draft.effective : today}
									/>
								{:else}<p class="text-destructive text-sm">{workspace.t('ui.ws.tour.removing')}</p>{/if}
							</article>
						{/each}
						{#if !source.visits}<Button variant="outline" class="w-full" type="button" onclick={() => add()}>
								{workspace.t('ui.ws.tour.add')}
							</Button>{/if}{/key}{/if}
			</div>
			<Sheet.Footer
				{@attach actionBar}
				class="border-t [@media(max-height:480px)]:flex-row [@media(max-height:480px)]:justify-end [@media(max-height:480px)]:py-2"
			>
				{#if conflicting}<p role="alert" class="text-destructive text-sm">{workspace.t('ui.ws.tour.scope_conflict')}</p>
				{:else if error}<p role="alert" class="text-destructive text-sm">{error}</p>
				{:else if changes.length && !cmd.success && (days.some((d) => d !== draft && d.rows.some( (r) => changed(d, r) )) || changes.every((c) => !c.values || c.values.title.trim()))}
					<p role="alert" class="text-destructive text-sm">{workspace.t('ui.ws.tour.invalid')}</p>
				{/if}
				<Button class="pointer-coarse:min-h-11" type="submit" disabled={busy || conflicting || !cmd.success}>
					{workspace.t(review ? 'ui.ws.tour.apply' : 'ui.ws.tour.preview')}
				</Button>
				<Button
					class="pointer-coarse:min-h-11"
					type="button"
					variant="outline"
					disabled={busy}
					onclick={() => (review ? (review = null) : requestClose())}
				>
					{workspace.t(review ? 'ui.ws.tour.back' : 'ui.ws.cancel')}
				</Button>
			</Sheet.Footer>
		</form>
		<ConfirmDialog bind:request={confirmation} />
	</Sheet.Content>
</Sheet.Root>
