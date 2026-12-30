<script lang="ts">
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { timeOfDay } from '@clinks/domain/dates';
	import { requiredBreakMinutes, workDayKinds, isWorkDayKind } from '@clinks/domain/work-time';
	import * as Alert from '@clinks/ui/components/ui/alert';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import Choice from '#lib/components/common/Choice.svelte';
	import TimeBlocks from './TimeBlocks.svelte';
	import TimeDayExtras from './TimeDayExtras.svelte';
	import TimeTimeline from './TimeTimeline.svelte';
	import { formatMinutes } from '#lib/features/time/time-format';
	import { type TimeTracking } from '#lib/features/time/time-tracking.svelte';
	import { workBlockKindLabels, workDayKindLabels } from '#lib/features/time/labels';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** The chosen day: its plan and balance, the bar of the day, the blocks, extras and what changed. */
	let { model, onToday }: { model: TimeTracking; onToday?: () => void } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const heading = `${uid}-title`;
	const day = $derived(model.dayOf(model.selected));
	const kind = $derived(day?.kind ?? 'work');
	const balance = $derived(model.balance(model.selected));
	const blocks = $derived(model.blocksOf(model.selected));
	const week = $derived(model.weekOf(model.selected));
	const locked = $derived(week !== undefined);
	const absent = $derived(kind !== 'work' && kind !== 'off');
	const history = $derived(
		blocks
			.flatMap((b) => [
				{
					at: b.startsAt,
					text: workspace.t(b.kind === 'break' ? 'ui.ws.time.history_break' : 'ui.ws.time.history_work', {
						note: b.note,
					}),
				},
				...(b.endsAt
					? [
							{
								at: b.endsAt,
								text: workspace.t('ui.ws.time.history_end', { kind: workspace.t(workBlockKindLabels[b.kind]) }),
							},
						]
					: []),
				...(b.revision > 1 ? [{ at: b.updatedAt, text: workspace.t('ui.ws.time.history_corrected') }] : []),
			])
			.sort((a, b) => b.at.localeCompare(a.at)),
	);
	const limit = $derived(balance.worked > 9 * 60 ? 9 : balance.worked > 7 * 60 ? 7 : 5.5);
</script>

<section class="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-4 lg:gap-6" aria-labelledby={heading}>
	<div class="flex flex-wrap items-start justify-between gap-3">
		<div class="min-w-0">
			<h2 id={heading} class="text-base font-semibold tracking-tight lg:text-xl">
				{workspace.i18n.format(model.selected, { weekday: 'long', day: 'numeric', month: 'long' })}
			</h2>
			<p class="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2 text-sm tabular-nums">
				<span>
					{workspace.t('ui.ws.time.target')}
					<strong class="text-foreground font-medium">{formatMinutes(balance.target)}</strong>
				</span>
				<span aria-hidden="true">·</span>
				<span>
					{workspace.t('ui.ws.time.actual')}
					<strong class="text-foreground font-medium">{formatMinutes(balance.worked + balance.credited)}</strong>
				</span>
				<span aria-hidden="true">·</span>
				<span
					class="font-semibold {balance.balance < 0
						? 'text-red-700 dark:text-red-400'
						: 'text-emerald-700 dark:text-emerald-400'}"
				>
					{formatMinutes(balance.balance, true)}
				</span>
			</p>
		</div>
		<div class="flex flex-wrap items-center gap-2">
			{#if model.selected !== model.today}<Button
					variant="outline"
					size="sm"
					onclick={() => {
						model.selected = model.today;
						onToday?.();
					}}
				>
					{workspace.t('ui.ws.time.today')}
				</Button>{/if}
			<Choice
				field={{
					size: 'sm',
					class: 'w-40',
					label: workspace.t('ui.ws.time.day_kind'),
					disabled: locked || kind === 'vacation',
				}}
				value={kind}
				options={workDayKinds
					.filter((k) => k !== 'vacation' || kind === 'vacation')
					.map((k) => ({ value: k, label: workspace.t(workDayKindLabels[k]) }))}
				onchange={(value) => {
					if (isWorkDayKind(value)) void model.days.setKind(value);
				}}
			/>
		</div>
	</div>

	{#if kind === 'work' || blocks.length}<TimeTimeline {blocks} now={model.now} />{/if}

	{#if balance.missingBreak > 0}
		<Alert.Root
			class="border-amber-300/70 bg-amber-50 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200"
		>
			<TriangleAlert />
			<Alert.Description class="flex flex-wrap items-center justify-between gap-2 text-current">
				<span>
					{workspace.t('ui.ws.time.break_missing', {
						hours: String(limit).replace('.', ','),
						required: requiredBreakMinutes(balance.worked),
						missing: balance.missingBreak,
					})}
				</span>
				{#if !locked}<Button
						size="xs"
						class="bg-amber-600 text-white hover:bg-amber-700"
						onclick={() => model.blocks.completeBreak(model.selected)}
					>
						{workspace.t('ui.ws.time.break_fix', { missing: balance.missingBreak })}
					</Button>{/if}
			</Alert.Description>
		</Alert.Root>
	{/if}

	{#if locked}<p class="text-muted-foreground text-sm">
			{workspace.t(week?.status === 'approved' ? 'ui.ws.time.gap_locked' : 'ui.ws.time.locked')}
		</p>{/if}

	{#if absent}
		<div class="grid divide-y rounded-xl border">
			<div class="flex items-start gap-3 px-3 py-3">
				<div class="grid flex-1 gap-0.5">
					<label for="{uid}-half" class="text-sm font-medium">{workspace.t('ui.ws.time.half_day')}</label>
					<p id="{uid}-half-hint" class="text-muted-foreground text-xs">{workspace.t('ui.ws.time.half_day_hint')}</p>
				</div>
				<Switch
					id="{uid}-half"
					aria-describedby="{uid}-half-hint"
					checked={day?.half ?? false}
					disabled={locked || kind === 'vacation'}
					onCheckedChange={(half) => model.days.setHalf(half)}
				/>
			</div>
			<p class="text-muted-foreground px-3 py-3 text-sm">
				{workspace.t('ui.ws.time.credited', {
					time: formatMinutes(balance.credited),
					kind: workspace.t(workDayKindLabels[kind]),
				})}
			</p>
		</div>
	{/if}

	{#if !absent || day?.half || blocks.length}
		{#key model.selected}<TimeBlocks {model} {locked} />{/key}
	{/if}

	<TimeDayExtras {model} {locked} />

	<details class="group border-t pt-3">
		<summary
			class="text-muted-foreground hover:text-foreground flex min-h-9 cursor-pointer list-none items-center gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden"
		>
			<ChevronRight class="size-4 transition-transform group-open:rotate-90" aria-hidden="true" />
			{workspace.t('ui.ws.time.history')}
			<span class="ms-auto text-xs font-normal tabular-nums">
				{history.length === 1
					? workspace.t('ui.ws.time.history_one')
					: workspace.t('ui.ws.time.history_many', { count: history.length })}
			</span>
		</summary>
		<ul class="grid gap-1.5 ps-6 pt-2 text-xs">
			{#each history as entry, i (i)}
				<li class="flex gap-3">
					<span class="text-muted-foreground w-12 shrink-0 tabular-nums">{timeOfDay(entry.at)}</span>
					<span>{entry.text}</span>
				</li>
			{:else}<li class="text-muted-foreground">{workspace.t('ui.ws.time.history_empty')}</li>{/each}
		</ul>
	</details>
</section>
