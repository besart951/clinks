<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { addDays } from '@clinks/domain/dates';
	import { Button } from '@clinks/ui/components/ui/button';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import PersonAvatar from '#lib/components/common/PersonAvatar.svelte';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import ToggleChoice from '#lib/components/common/ToggleChoice.svelte';
	import TimeTeamSheet from './TimeTeamSheet.svelte';
	import TimeGaps from './TimeGaps.svelte';
	import type { CalendarDate } from '@clinks/domain/records';
	import type { UserId } from '@clinks/domain/ids';
	import TimePayroll from './TimePayroll.svelte';
	import TargetTimeValue from './TargetTimeValue.svelte';
	import type { TargetTimes } from '#lib/features/time/target-times.svelte';
	import type { TimeAccounts } from '#lib/features/time/time-accounts.svelte';
	import { formatMinutes } from '#lib/features/time/time-format';
	import { type TeamWeek } from '#lib/features/time/time-data';
	import { type TimeTracking } from '#lib/features/time/time-tracking.svelte';
	import { teamFilterLabels, weekStatusTone, workWeekStatusLabels } from '#lib/features/time/labels';
	import { useWorkspace } from '#lib/workspace.svelte';
	import FileDown from '@lucide/svelte/icons/file-down';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Users from '@lucide/svelte/icons/users';

	/** The team's week for approvers: hours, balance and hints per person; approve one or all handed-in weeks. */
	let { model, accounts, targets }: { model: TimeTracking; accounts: TimeAccounts; targets: TargetTimes } = $props();
	const workspace = useWorkspace();
	const filters = ['all', 'submitted', 'hints'] as const;
	let filter = $state<(typeof filters)[number]>('all'),
		busy = $state(false),
		opened = $state<{ id: UserId; date?: CalendarDate } | null>(null),
		payrollOpen = $state(false);
	const rows = $derived(model.team);
	const hinted = (row: TeamWeek) => row.missingBreaks > 0 || row.absences > 0;
	const shown = $derived(
		rows.filter((row) =>
			filter === 'submitted' ? row.week?.status === 'submitted' : filter === 'hints' ? hinted(row) : true,
		),
	);
	/** One grid for the header and every row, so the columns line up. */
	const columns = 'sm:grid-cols-[minmax(0,1fr)_8rem_7.5rem_9rem]';
	const pending = $derived(rows.filter((row) => row.week?.status === 'submitted').length);

	const openedRow = $derived.by(() => {
		const row = rows.find((row) => row.person.id === opened?.id);
		return row ? { ...row, focusDate: opened?.date } : null;
	});

	async function act(action: () => Promise<unknown>) {
		if (busy) return;
		busy = true;
		try {
			await workspace.run(action);
			// The change notification starts a background read. Keep stale week actions disabled until the list catches up.
			await model.resource.reload(true);
		} finally {
			busy = false;
		}
	}
</script>

{#snippet status(row: TeamWeek)}
	<StatusBadge
		tone={row.week ? weekStatusTone[row.week.status] : null}
		label={workspace.t(row.week ? workWeekStatusLabels[row.week.status] : 'ui.ws.time.week_open')}
	/>
{/snippet}

<section class="grid grid-cols-[minmax(0,1fr)] gap-4" aria-labelledby="time-team">
	<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
		<div class="min-w-0 flex-1 basis-64">
			<h2 id="time-team" class="text-xl font-semibold tracking-tight">
				{workspace.t('ui.ws.time.team_title', { number: model.weekNumber })}
			</h2>
			<p class="text-muted-foreground text-sm">
				{workspace.i18n.format(model.week[0], { day: 'numeric', month: 'long' })} – {workspace.i18n.format(
					model.week[6],
					{
						day: 'numeric',
						month: 'long',
					},
				)}
			</p>
		</div>
		<div class="flex items-center gap-1">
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
		<Button variant="outline" onclick={() => (payrollOpen = true)}>
			<FileDown />{workspace.t('ui.ws.time.export_open')}
		</Button>
		<Button disabled={!pending || busy} onclick={() => act(() => model.weeks.approveAll())}>
			{workspace.t('ui.ws.time.approve_all', { count: pending })}
		</Button>
	</div>
	<TimeGaps {model} team onpick={({ userId, date }) => (opened = { id: userId, date })} />
	<ToggleChoice
		choice={{
			id: 'time-team-filter',
			label: workspace.t('ui.ws.time.team_filter'),
			look: 'pills',
			quiet: true,
			options: filters.map((f) => ({
				value: f,
				label: workspace.t(teamFilterLabels[f], {
					count: f === 'all' ? rows.length : f === 'submitted' ? pending : rows.filter(hinted).length,
				}),
			})),
		}}
		value={filter}
		onchange={(value) => (filter = filters.find((f) => f === value) ?? 'all')}
	/>
	{#if shown.length}
		<div>
			<div
				class="text-muted-foreground hidden border-b px-2 pb-2 text-[11px] font-medium tracking-wider uppercase sm:grid {columns}"
				aria-hidden="true"
			>
				<span>{workspace.t('ui.ws.time.col_person')}</span>
				<span class="grid grid-cols-[3.5rem_3.5rem] justify-end gap-2 text-end">
					<span>{workspace.t('ui.ws.time.col_worked')}</span>
					<span>{workspace.t('ui.ws.time.col_balance')}</span>
				</span>
				<span class="text-center">{workspace.t('ui.ws.time.col_status')}</span>
				<span class="text-end">{workspace.t('ui.ws.time.col_actions')}</span>
			</div>
			<ul class="divide-y border-b">
				{#each shown as row (row.person.id)}
					{@const target = targets.of(row.person, model.week[0])}
					<li class="hover:bg-muted/40 flex flex-col gap-2 px-2 py-3 sm:grid sm:items-center sm:gap-4 {columns}">
						<div class="flex min-w-0 items-center gap-3">
							<PersonAvatar person={row.person} size="sm" />
							<div class="min-w-0">
								<button
									type="button"
									class="hover:text-primary focus-visible:ring-ring max-w-full truncate rounded-sm text-start text-sm font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
									aria-label={workspace.t('ui.ws.time.open_days', { name: row.person.name })}
									onclick={() => (opened = { id: row.person.id })}
								>
									{row.person.name}
								</button>
								<p class="text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
									<span class="truncate">{row.person.jobTitle || row.person.email}</span>
									<TargetTimeValue
										{target}
										access={targets.access(target, 'all')}
										onsave={(minutes, from) => targets.save(target, minutes, from)}
									/>
									{#if row.missingBreaks}<StatusBadge
											tone="warning"
											label={workspace.t('ui.ws.time.hint_breaks', { count: row.missingBreaks })}
										/>{/if}
									{#if row.absences}<StatusBadge
											tone="neutral"
											label={row.absences === 1
												? workspace.t('ui.ws.time.hint_absence')
												: workspace.t('ui.ws.time.hint_absences', { count: row.absences })}
										/>{/if}
								</p>
							</div>
							<!-- On phones the status sits top right of the card. -->
							<div class="ms-auto shrink-0 self-start sm:hidden">{@render status(row)}</div>
						</div>
						<div class="flex flex-wrap items-center gap-x-3 gap-y-2 ps-11 sm:contents">
							<p
								class="grid grid-cols-[auto_auto] items-baseline gap-2 tabular-nums sm:grid-cols-[3.5rem_3.5rem] sm:justify-end sm:text-end"
							>
								<span class="text-sm font-medium">
									<span class="sr-only">{workspace.t('ui.ws.time.col_worked')}</span>
									{formatMinutes(row.worked)}
								</span>
								<span class="text-xs {row.balance < 0 ? 'text-red-700 dark:text-red-400' : 'text-muted-foreground'}">
									<span class="sr-only">{workspace.t('ui.ws.time.col_balance')}</span>
									{formatMinutes(row.balance, true)}
								</span>
							</p>
							<div class="hidden sm:flex sm:justify-center">{@render status(row)}</div>
							<div class="ms-auto flex items-center justify-end gap-1 sm:ms-0">
								{#if row.week?.status === 'submitted'}
									{@const week = row.week}
									<Button
										variant="outline"
										size="sm"
										aria-label={workspace.t('ui.ws.time.approve', { name: row.person.name })}
										disabled={busy}
										onclick={() => act(() => model.weeks.approve(week))}
									>
										<Check />
										{workspace.t('ui.ws.time.approve_short')}
									</Button>
								{/if}
								{#if row.week}
									{@const week = row.week}
									{@const label = workspace.t('ui.ws.time.hand_back_name', { name: row.person.name })}
									<Button
										variant="ghost"
										size="icon-sm"
										aria-label={label}
										title={label}
										disabled={busy}
										onclick={() => act(() => model.weeks.handBack(week))}
									>
										<RotateCcw />
									</Button>
								{/if}
							</div>
						</div>
					</li>
				{/each}
			</ul>
		</div>
	{:else}<EmptyState icon={Users} title={workspace.t('ui.ws.time.team_empty')} />{/if}
</section>

<TimeTeamSheet
	bind:open={() => opened !== null, (open) => !open && (opened = null)}
	tracking={{ model, accounts }}
	row={openedRow}
	review={{
		busy,
		onapprove: (row) => row.week && act(() => model.weeks.approve(row.week!)),
		onhandback: (row) => row.week && act(() => model.weeks.handBack(row.week!)),
	}}
/>

<TimePayroll bind:open={payrollOpen} {accounts} />
