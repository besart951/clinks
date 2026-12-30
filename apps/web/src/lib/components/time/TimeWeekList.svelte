<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import { tick } from 'svelte';
	import TimeDay from './TimeDay.svelte';
	import TimeGaps from './TimeGaps.svelte';

	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { addDays } from '@clinks/domain/dates';
	import type { CalendarDate } from '@clinks/domain/records';
	import { Button } from '@clinks/ui/components/ui/button';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import { formatMinutes } from '#lib/features/time/time-format';
	import { type TimeTracking } from '#lib/features/time/time-tracking.svelte';
	import { timeDots, weekStatusTone, workDayKindLabels, workWeekStatusLabels } from '#lib/features/time/labels';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** The selected week: one row per day with its time and state, the week's balance and the hand-in. */
	let { model, inline }: { model: TimeTracking; inline: boolean } = $props();
	const uid = $props.id();
	let expanded = $state(false);
	async function revealSelected() {
		await tick();
		const row = document.getElementById(`${uid}-${model.selected}`);
		row?.focus({ preventScroll: true });
		row?.scrollIntoView({ block: 'start' });
	}
	function pick(date: CalendarDate) {
		expanded = inline && (!expanded || model.selected !== date);
		model.selected = date;
		if (expanded) void revealSelected();
	}
	function shiftWeek(step: number) {
		expanded = false;
		model.selected = addDays(model.selected, step * 7);
	}
	function escape(event: KeyboardEvent) {
		if (!inline || !expanded || event.key !== 'Escape' || event.defaultPrevented) return;
		const row = document.getElementById(`${uid}-${model.selected}`);
		if (event.target instanceof Element && row?.parentElement?.contains(event.target)) {
			event.preventDefault();
			expanded = false;
			row.focus();
		}
	}
	const workspace = useWorkspace();
	let busy = $state(false);
	const week = $derived(model.weekOf(model.selected));
	const balance = $derived(model.weekBalance());

	function row(date: CalendarDate) {
		const day = model.dayOf(date);
		const b = model.balance(date);
		const blocks = model.blocksOf(date);
		const running = blocks.some((x) => x.endsAt === null);
		const absent = day && day.kind !== 'work' && day.kind !== 'off';
		const free = b.target === 0 && blocks.length === 0;
		return {
			hint:
				b.missingBreak > 0
					? workspace.t('ui.ws.time.break_short')
					: running
						? workspace.t('ui.ws.time.running')
						: absent
							? workspace.t(workDayKindLabels[day.kind])
							: free
								? workspace.t('ui.ws.time.free')
								: '',
			warning: b.missingBreak > 0,
			time: free ? '–' : formatMinutes(b.worked + b.credited),
			dot:
				b.missingBreak > 0
					? timeDots.warning
					: running
						? `${timeDots.running} animate-pulse motion-reduce:animate-none`
						: absent
							? timeDots.absence
							: b.worked > 0
								? timeDots.done
								: timeDots.none,
		};
	}

	async function act(action: () => Promise<void>) {
		busy = true;
		try {
			await action();
		} finally {
			busy = false;
		}
	}
</script>

<svelte:window onkeydown={escape} />

<section class="grid min-w-0 grid-cols-1 gap-1" aria-labelledby="time-week">
	<div class="flex items-center gap-1 ps-2">
		<h2 id="time-week" class="flex-1 text-sm font-semibold">
			{workspace.t('ui.ws.time.week', { number: model.weekNumber })}
			<span class="text-muted-foreground font-normal">
				· {workspace.i18n.format(model.week[0], { day: 'numeric', month: 'numeric' })} – {workspace.i18n.format(
					model.week[6],
					{
						day: 'numeric',
						month: 'numeric',
					},
				)}
			</span>
		</h2>
		<Button
			variant="ghost"
			size="icon-sm"
			class="touch-target"
			aria-label={workspace.t('ui.ws.time.week_prev')}
			onclick={() => shiftWeek(-1)}
		>
			<ChevronLeft />
		</Button>
		<Button
			variant="ghost"
			size="icon-sm"
			class="touch-target"
			aria-label={workspace.t('ui.ws.time.week_next')}
			onclick={() => shiftWeek(1)}
		>
			<ChevronRight />
		</Button>
	</div>
	<TimeGaps
		{model}
		onpick={({ date }) => {
			model.selected = date;
			expanded = inline;
			void revealSelected();
		}}
	/>
	<ul class="grid min-w-0 grid-cols-1 gap-0.5">
		{#each model.week as date (date)}
			{@const r = row(date)}
			{@const open = inline && expanded && model.selected === date}
			<li>
				<button
					type="button"
					id="{uid}-{date}"
					class="hover:bg-muted/60 aria-[current=date]:bg-muted grid min-h-11 w-full scroll-mt-14 items-center gap-2 rounded-lg px-2 text-start {inline
						? 'grid-cols-[2.75rem_minmax(0,1fr)_auto_0.5rem_1rem]'
						: 'grid-cols-[2.75rem_minmax(0,1fr)_auto_0.5rem]'}"
					aria-expanded={inline ? open : undefined}
					aria-controls={open ? uid + '-details' : undefined}
					aria-current={model.selected === date ? 'date' : undefined}
					onclick={() => pick(date)}
				>
					<span class="leading-tight">
						<span class="block text-sm font-medium">{workspace.i18n.format(date, { weekday: 'short' })}</span>
						<span class="text-muted-foreground block text-[11px] tabular-nums">
							{workspace.i18n.format(date, { day: 'numeric', month: 'numeric' })}
						</span>
					</span>
					<span class="min-w-0 truncate">
						{#if r.warning}<StatusBadge tone="warning" label={r.hint} />
						{:else}<span class="text-muted-foreground text-xs">{r.hint}</span>{/if}
					</span>
					<span class="text-sm tabular-nums {r.time === '–' ? 'text-muted-foreground' : 'font-medium'}">{r.time}</span>
					<span class="size-1.5 rounded-full {r.dot}" aria-hidden="true"></span>
					{#if inline}<ChevronDown
							class="size-4 text-muted-foreground {open ? 'rotate-180' : ''}"
							aria-hidden="true"
						/>{/if}
				</button>
				{#if open}
					<div id="{uid}-details" class="bg-card my-2 min-w-0 rounded-[var(--detail-radius)] border p-3">
						<TimeDay {model} onToday={revealSelected} />
					</div>
				{/if}
			</li>
		{/each}
	</ul>
	<div class="mt-2 flex items-center gap-2 border-t px-2 pt-3">
		<div class="min-w-0 flex-1">
			<p class="text-muted-foreground text-[11px]">{workspace.t('ui.ws.time.week_balance')}</p>
			<p
				class="text-[15px] font-semibold tabular-nums {balance < 0
					? 'text-red-700 dark:text-red-400'
					: 'text-emerald-700 dark:text-emerald-400'}"
			>
				{formatMinutes(balance, true)}
			</p>
		</div>
		{#if week}
			<StatusBadge tone={weekStatusTone[week.status]} label={workspace.t(workWeekStatusLabels[week.status])} />
			{#if week.status === 'submitted'}<Button
					variant="ghost"
					size="sm"
					disabled={busy}
					onclick={() => act(() => model.weeks.withdrawWeek())}
				>
					{workspace.t('ui.ws.time.withdraw_week')}
				</Button>{/if}
		{:else}<Button variant="outline" size="sm" disabled={busy} onclick={() => act(() => model.weeks.submitWeek())}>
				{workspace.t('ui.ws.time.submit_week')}
			</Button>{/if}
	</div>
</section>
