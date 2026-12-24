<script lang="ts">
	import { untrack, tick } from 'svelte';
	import ConfirmDialog, { confirmDiscard, type ConfirmRequest } from '#lib/components/common/ConfirmDialog.svelte';
	import type { Appointment } from '@clinks/domain/appointments';
	import type { VisitNeed } from '@clinks/domain/care';
	import { planCommand, type PlanChange, type PlanResult } from '@clinks/contracts/tour';
	import { actionBar } from '@clinks/ui/kit/action-bar';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { newTreatment, treatmentRows, treatmentChange, type TreatmentRow } from '#lib/features/spitex/treatment';
	import TreatmentFields from './TreatmentFields.svelte';
	import { calendarDateIn } from '@clinks/domain/spitex-release';
	import { selectable } from '@clinks/domain/tour-slots';
	import { addDays, isoWeekday, startOfWeek, minutesBetween } from '@clinks/domain/dates';
	let {
		partyId,
		from: anchor,
		source,
		close,
	}: {
		partyId: string;
		from: string;
		source: { today?: string; needs: VisitNeed[]; visits?: Appointment[]; name?: string; focusId?: string };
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
	const week = $derived(Array.from({ length: 7 }, (_, index) => addDays(startOfWeek(anchor), index)));
	const past = $derived(!!source.today && from < source.today);
	const visitsOn = (date: string) => source.visits?.filter((v) => calendarDateIn(v.start, zone) === date) ?? [];
	const locked = $derived(visitsOn(from).filter((v) => past || !selectable(v)));
	function loadDay(date: string) {
		const rows = treatmentRows(date, source.needs, source.visits, zone);
		return { rows, original: new Map(rows.map((r) => [r.id, JSON.stringify(r.values)])) };
	}
	let draft = $state(untrack(() => loadDay(anchor)));
	function chooseDay(date: string) {
		if (changes.length || busy) return;
		from = date;
		draft = loadDay(date);
	}
	const scopes = ['one', 'week', 'future'] as const;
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
	const changes = $derived<PlanChange[]>(
		draft.rows
			.filter((r) => r.removed || JSON.stringify(r.values) !== draft.original.get(r.id))
			.map((row) => treatmentChange(row, from)),
	);
	const cmd = $derived(planCommand.safeParse({ partyId, from, changes, token: review?.token ?? null }));
	async function add(copy?: TreatmentRow) {
		const row = newTreatment(from, copy ? $state.snapshot(copy.values) : undefined);
		if (copy?.single || copy?.occurrence)
			Object.assign(row.values, {
				intervalDays: null,
				intervalWeeks: 1,
				weekdays: [isoWeekday(from)],
				endsOn: addDays(from, 27),
			});
		draft.rows.push(row);
		await tick();
		body.querySelector<HTMLInputElement>('article:last-of-type input')?.focus();
	}
	function remove(row: TreatmentRow) {
		if (row.revision) row.removed = !row.removed;
		else draft.rows = draft.rows.filter((r) => r !== row);
	}
	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy || !cmd.success) return;
		busy = true;
		error = '';
		const command = cmd.data;
		try {
			const result = await workspace.run(() => workspace.capacity.revise(command), {
				success: review ? 'ui.ws.calendar.saved' : undefined,
				onError: (message) => (error = message),
			});
			if (result && review) close();
			else {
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
				{workspace.t('ui.ws.tour.from', { date: workspace.i18n.date(from) })}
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
					{#each changes as c (c.id)}
						{#if source.visits}<p class="font-medium text-sm">
								{workspace.t(
									c.single ? 'ui.ws.tour.scope_one' : c.weekOnly ? 'ui.ws.tour.scope_week' : 'ui.ws.tour.scope_future',
								)} · {workspace.i18n.date(from)}
							</p>{/if}
						<p class="text-sm wrap-anywhere">
							{c.values
								? c.values.title +
									' · ' +
									(c.values.durationOnly ? workspace.t('ui.ws.tour.flex') : c.values.startTime) +
									' · ' +
									workspace.t('ui.ws.tour.minutes', { count: c.values.durationMinutes })
								: workspace.t('ui.ws.tour.removed') +
									' · ' +
									draft.rows.find((r) => r.id === c.id || r.occurrence?.id === c.id)?.values.title}
						</p>
					{/each}
				{:else}
					{#if source.visits}
						<fieldset class="grid min-w-0 grid-cols-7 gap-1" disabled={changes.length > 0}>
							<legend class="mb-2 text-sm font-medium">
								{workspace.t('ui.ws.tour.week')} · {workspace.i18n.date(week[0])} – {workspace.i18n.date(week[6])}
							</legend>
							{#each week as date (date)}
								<Button
									type="button"
									variant={from === date ? 'default' : 'outline'}
									class="h-auto min-w-0 flex-col gap-0 px-0 py-2"
									aria-pressed={from === date}
									aria-label={workspace.i18n.format(date, { weekday: 'long', day: 'numeric', month: 'long' })}
									onclick={() => chooseDay(date)}
								>
									<span>{workspace.i18n.format(date, { weekday: 'short' })}</span>
									<span class="text-xs tabular-nums">{visitsOn(date).length}</span>
								</Button>
							{/each}
						</fieldset>
						{#if changes.length}<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.tour.day_draft')}</p>{/if}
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
					{#if !past}
						{#each draft.rows as row, i (row.id)}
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
									{#if !row.removed}<Button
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
								{#if row.occurrence}
									<fieldset class="flex min-w-0 flex-wrap gap-1">
										<legend class="mb-1 text-sm font-medium">{workspace.t('ui.ws.tour.scope')}</legend>
										{#each scopes as mode (mode)}
											<Button
												type="button"
												variant={row.scope === mode ? 'default' : 'outline'}
												size="sm"
												class="pointer-coarse:min-h-12"
												aria-pressed={row.scope === mode}
												onclick={() => (row.scope = mode)}
											>
												{workspace.t(`ui.ws.tour.scope_${mode}`)}
											</Button>
										{/each}
									</fieldset>
								{/if}
								{#if !row.removed}<TreatmentFields
										bind:v={row.values}
										single={row.single || (!!row.occurrence && row.scope !== 'future')}
										{from}
									/>
								{:else}<p class="text-destructive text-sm">{workspace.t('ui.ws.tour.removing')}</p>{/if}
							</article>
						{/each}
						<Button variant="outline" class="w-full" type="button" onclick={() => add()}>
							{workspace.t('ui.ws.tour.add')}
						</Button>
					{/if}
				{/if}
			</div>
			<Sheet.Footer
				{@attach actionBar}
				class="border-t [@media(max-height:480px)]:flex-row [@media(max-height:480px)]:justify-end [@media(max-height:480px)]:py-2"
			>
				{#if error}<p role="alert" class="text-destructive text-sm">{error}</p>
				{:else if changes.length && !cmd.success && changes.every((c) => !c.values || c.values.title.trim())}
					<p role="alert" class="text-destructive text-sm">{workspace.t('ui.ws.tour.invalid')}</p>
				{/if}
				<Button class="pointer-coarse:min-h-11" type="submit" disabled={busy || !cmd.success}>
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
