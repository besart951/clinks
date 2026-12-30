<!--
	Repeats one person's assignment over a series: the rhythm, and a calendar of the days it meets. A day can be left
	out; a day on which the person is not free stays open.
-->
<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import CircleQuestionMark from '@lucide/svelte/icons/circle-question-mark';
	import Minus from '@lucide/svelte/icons/minus';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
	import Segments from '#lib/components/common/Segments.svelte';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import { visitCount } from '#lib/features/spitex/load';
	import { saveRule } from '#lib/features/spitex/save-rule';
	import { visitFrequency } from '#lib/features/spitex/visit-plan';
	import { VisitSeriesModel, type SeriesDayState, type SeriesSource } from '#lib/features/spitex/visit-series.svelte';
	import type { ConfirmRequest } from '#lib/state/confirmation';
	import { useWorkspace } from '#lib/workspace.svelte';
	import VisitAssignee from './VisitAssignee.svelte';

	let { source, staff, close }: { source: SeriesSource; staff: Person[]; close: () => void } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const series = new VisitSeriesModel(
		workspace.capacity,
		() => source,
		workspace.session.tenant?.timeZone ?? 'Europe/Zurich',
	);
	let pointed = $state<string | null>(null);
	let busy = $state(false);
	let confirmation = $state.raw<ConfirmRequest | null>(null);
	const rules = $derived(source.need.visitRules?.assignments ?? []);
	const looks = {
		ready: { icon: Check, class: 'border-success/60 tint-success text-success' },
		blocked: { icon: TriangleAlert, class: 'border-warning/60 border-dashed tint-warning text-warning' },
		unclear: { icon: CircleQuestionMark, class: 'border-warning/60 border-dashed text-warning' },
		skipped: { icon: Minus, class: 'border-dashed text-muted-foreground' },
		unchecked: { icon: null, class: 'border-primary/60 tint-primary text-primary' },
	} satisfies Record<SeriesDayState, { icon: typeof Check | null; class: string }>;

	const nameOf = (id: string) => staff.find((person) => person.id === id)?.name;
	const weekday = (day: number) => workspace.i18n.format(new Date(2024, 0, day, 12), { weekday: 'short' });
	const longDay = (date: string) => workspace.i18n.format(date, { weekday: 'long', day: 'numeric', month: 'long' });
	/** What happens on a day, read out with its button and shown under the calendar. */
	function explain(date: string, state: SeriesDayState) {
		const taken = series.itemsOn(date).find(({ row }) => row.assigneeId && row.assigneeId !== series.userId);
		const holder = taken && nameOf(taken.row.assigneeId!);
		return [
			longDay(date),
			workspace.t(`ui.ws.plan_panel.day.${state}`),
			holder && workspace.t('ui.ws.plan_panel.taken', { name: holder }),
		]
			.filter(Boolean)
			.join(' · ');
	}
	const summary = $derived(
		series.items.length
			? [
					workspace.t('ui.ws.weekplan.affected', { count: series.selected.length, total: series.items.length }),
					series.open && workspace.t('ui.ws.plan_panel.stay_open', { visits: visitCount(workspace, series.open) }),
				]
					.filter(Boolean)
					.join(' · ')
			: workspace.t('ui.ws.plan_panel.no_days'),
	);

	async function save(change: ReturnType<typeof series.change>) {
		if (busy) return;
		busy = true;
		const saved = await saveRule(workspace, source.need.id, change);
		busy = false;
		if (saved) close();
	}
	function stop(ruleId: string) {
		confirmation = {
			title: workspace.t('ui.ws.weekplan.stop'),
			description: workspace.t('ui.ws.weekplan.stop_info'),
			confirmLabel: workspace.t('ui.ws.weekplan.stop'),
			onConfirm: () => save({ revision: source.need.revision, action: { kind: 'revoke', ruleId }, visits: [] }),
		};
	}
</script>

<form
	class="grid min-w-0 gap-4"
	aria-label={workspace.t('ui.ws.weekplan.repeat_assign')}
	onsubmit={(event) => {
		event.preventDefault();
		void save(series.change());
	}}
>
	{#each rules as rule (rule.id)}
		<div class="bg-muted flex flex-wrap items-center justify-between gap-2 rounded-lg p-2.5">
			<p class="min-w-0 wrap-anywhere">
				<span class="font-medium">{nameOf(rule.userId) ?? workspace.t('ui.ws.weekplan.assigned')}</span>
				<span class="text-muted-foreground block text-xs">
					{visitFrequency(workspace, rule.unit, rule.interval)}{#if rule.days}
						· {rule.days.map(weekday).join(', ')}{/if} · {rule.until
						? workspace.i18n.date(rule.until)
						: workspace.t('ui.ws.weekplan.indefinite')}
				</span>
			</p>
			<Button type="button" variant="outline" size="sm" class="pointer-coarse:min-h-11" onclick={() => stop(rule.id)}>
				{workspace.t('ui.ws.weekplan.stop')}
			</Button>
		</div>
	{/each}

	<VisitAssignee
		{staff}
		label={workspace.t('ui.ws.plan_panel.assignee')}
		bind:value={series.userId}
		placeholder={workspace.t('ui.ws.weekplan.person')}
	/>

	<div class="grid min-w-0 gap-2" role="group" aria-labelledby="{uid}-rhythm">
		<p id="{uid}-rhythm">{workspace.t('ui.ws.spitex.repeat')}</p>
		<div class="flex items-center gap-2">
			<label class="flex items-center gap-2">
				{workspace.t('ui.ws.plan_panel.every')}
				<Input
					type="number"
					required
					min={1}
					max={52}
					class="w-16 tabular-nums"
					value={series.interval}
					oninput={(event) => series.setRhythm({ interval: event.currentTarget.valueAsNumber })}
				/>
			</label>
			<div class="min-w-0 flex-1 [&>[role=group]]:flex [&>[role=group]>button]:flex-1">
				<Segments
					label={workspace.t('ui.ws.spitex.unit')}
					options={[
						{ value: 'weeks', label: workspace.t('ui.ws.spitex.unit_weeks') },
						{ value: 'days', label: workspace.t('ui.ws.spitex.unit_days') },
					]}
					value={series.unit}
					onchange={(unit) => series.setRhythm({ unit })}
				/>
			</div>
		</div>
		{#if series.unit === 'weeks' && series.choices.length > 1}
			<div class="grid grid-cols-7 gap-1" role="group" aria-label={workspace.t('ui.ws.spitex.days')}>
				{#each series.choices as day (day)}
					<Button
						type="button"
						class="min-w-0 px-0 pointer-coarse:min-h-11"
						aria-pressed={series.weekdays.includes(day)}
						variant={series.weekdays.includes(day) ? 'default' : 'outline'}
						onclick={() => series.toggleWeekday(day)}
					>
						{weekday(day)}
					</Button>
				{/each}
			</div>
		{/if}
	</div>

	<label class="grid min-w-0 gap-1.5">
		{workspace.t('ui.ws.weekplan.until')}
		<Input
			type="date"
			min={series.from}
			value={series.until}
			oninput={(event) => series.setRhythm({ until: event.currentTarget.value })}
		/>
	</label>

	<section class="grid min-w-0 gap-2" aria-labelledby="{uid}-preview">
		<div class="flex items-center justify-between gap-2">
			<h3 id="{uid}-preview" class="font-medium">{workspace.t('ui.ws.weekplan.preview')}</h3>
			<div class="flex items-center gap-1">
				<span class="text-muted-foreground text-xs tabular-nums">
					{workspace.i18n.date(series.dates[0]!)} – {workspace.i18n.date(series.dates.at(-1)!)}
				</span>
				{#if series.canGoBack || series.canGoOn}
					<Button
						type="button"
						variant="ghost"
						size="icon-sm"
						class="pointer-coarse:size-11"
						disabled={!series.canGoBack}
						aria-label={workspace.t('ui.ws.plan_panel.earlier')}
						onclick={() => series.page(-1)}
					>
						<ChevronLeft />
					</Button>
					<Button
						type="button"
						variant="ghost"
						size="icon-sm"
						class="pointer-coarse:size-11"
						disabled={!series.canGoOn}
						aria-label={workspace.t('ui.ws.plan_panel.later')}
						onclick={() => series.page(1)}
					>
						<ChevronRight />
					</Button>
				{/if}
			</div>
		</div>
		<div class="grid grid-cols-7 gap-1 text-center">
			{#each [1, 2, 3, 4, 5, 6, 7] as day (day)}
				<span class="text-muted-foreground text-[11px]" aria-hidden="true">{weekday(day)}</span>
			{/each}
			{#each series.dates as date (date)}
				{@const state = series.stateOn(date)}
				{@const number = Number(date.slice(-2))}
				{#if state}
					{@const look = looks[state]}
					<button
						type="button"
						class="hover:border-foreground grid min-h-11 content-center justify-items-center rounded-md border text-xs font-medium tabular-nums {look.class}"
						aria-label={explain(date, state)}
						aria-pressed={state !== 'skipped'}
						onpointerenter={() => (pointed = date)}
						onpointerleave={() => (pointed = null)}
						onfocus={() => (pointed = date)}
						onblur={() => (pointed = null)}
						onclick={() => series.toggle(date)}
					>
						{number}
						{#if look.icon}<look.icon class="size-3" aria-hidden="true" />{/if}
					</button>
				{:else}
					<span
						class="text-muted-foreground grid min-h-11 place-content-center text-xs tabular-nums"
						aria-hidden="true"
					>
						{number}
					</span>
				{/if}
			{/each}
		</div>
		<!-- Two lines are reserved, so pointing at a day never moves the button below. -->
		<p role="status" class="text-muted-foreground min-h-8 text-xs">
			{pointed && series.stateOn(pointed) ? explain(pointed, series.stateOn(pointed)!) : summary}
		</p>
	</section>

	<div class="grid gap-2">
		<Button
			type="submit"
			class="h-auto min-h-9 whitespace-normal pointer-coarse:min-h-11"
			disabled={busy || !series.userId || !series.valid || !series.assignable}
		>
			{workspace.t('ui.ws.plan_panel.series_apply', { visits: visitCount(workspace, series.assignable) })}
		</Button>
		<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.weekplan.match')}</p>
	</div>
</form>
<ConfirmDialog bind:request={confirmation} />
