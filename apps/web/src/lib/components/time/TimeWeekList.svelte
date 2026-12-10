<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { addDays } from '@clinks/domain/dates';
	import type { CalendarDate } from '@clinks/domain/records';
	import { Button } from '@clinks/ui/components/ui/button';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import { formatMinutes, type TimeTracking } from '#lib/features/time/time-tracking.svelte';
	import { timeDots, weekStatusTone, workDayKindLabels, workWeekStatusLabels } from '#lib/features/time/labels';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** The selected week: one row per day with its time and state, the week's balance and the hand-in. */
	let {
		model,
		onpick,
	}: { model: TimeTracking; /** A day was tapped (the page opens it on a phone). */ onpick?: () => void } = $props();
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

<section class="grid gap-1" aria-labelledby="time-week">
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
			aria-label={workspace.t('ui.ws.time.week_prev')}
			onclick={() => (model.selected = addDays(model.selected, -7))}
		>
			<ChevronLeft />
		</Button>
		<Button
			variant="ghost"
			size="icon-sm"
			aria-label={workspace.t('ui.ws.time.week_next')}
			onclick={() => (model.selected = addDays(model.selected, 7))}
		>
			<ChevronRight />
		</Button>
	</div>
	<ul class="grid gap-0.5">
		{#each model.week as date (date)}
			{@const r = row(date)}
			<li>
				<button
					type="button"
					class="hover:bg-muted/60 aria-[current=date]:bg-muted grid min-h-11 w-full grid-cols-[2.75rem_minmax(0,1fr)_auto_0.5rem] items-center gap-2.5 rounded-lg px-2 text-start"
					aria-current={model.selected === date ? 'date' : undefined}
					onclick={() => {
						model.selected = date;
						onpick?.();
					}}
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
				</button>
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
					onclick={() => act(() => model.withdrawWeek())}
				>
					{workspace.t('ui.ws.time.withdraw_week')}
				</Button>{/if}
		{:else}<Button variant="outline" size="sm" disabled={busy} onclick={() => act(() => model.submitWeek())}>
				{workspace.t('ui.ws.time.submit_week')}
			</Button>{/if}
	</div>
</section>
