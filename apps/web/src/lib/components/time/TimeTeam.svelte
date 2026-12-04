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
	import { formatMinutes, type TeamWeek, type TimeTracking } from '#lib/features/time/time-tracking.svelte';
	import { teamFilterLabels, weekStatusTone, workWeekStatusLabels } from '#lib/features/time/labels';
	import { useWorkspace } from '#lib/workspace.svelte';
	import Users from '@lucide/svelte/icons/users';

	/** The team's week for approvers: hours, balance and hints per person; approve one or all handed-in weeks. */
	let { model }: { model: TimeTracking } = $props();
	const workspace = useWorkspace();
	const filters = ['all', 'submitted', 'hints'] as const;
	let filter = $state<(typeof filters)[number]>('all'),
		busy = $state(false);
	const rows = $derived(model.team);
	const hinted = (row: TeamWeek) => row.missingBreaks > 0 || row.absences > 0;
	const shown = $derived(
		rows.filter((row) =>
			filter === 'submitted' ? row.week?.status === 'submitted' : filter === 'hints' ? hinted(row) : true,
		),
	);
	const pending = $derived(rows.filter((row) => row.week?.status === 'submitted').length);

	async function act(action: () => Promise<unknown>) {
		busy = true;
		try {
			await action();
		} finally {
			busy = false;
		}
	}
</script>

<section class="grid gap-4" aria-labelledby="time-team">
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
		<Button disabled={!pending || busy} onclick={() => act(() => model.approveAll())}>
			{workspace.t('ui.ws.time.approve_all', { count: pending })}
		</Button>
	</div>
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
		<ul class="divide-y border-y">
			{#each shown as row (row.person.id)}
				<li class="hover:bg-muted/40 flex flex-wrap items-center gap-x-4 gap-y-2 px-2 py-3">
					<div class="flex min-w-0 flex-1 basis-56 items-center gap-3">
						<PersonAvatar person={row.person} size="sm" />
						<div class="min-w-0">
							<p class="truncate text-sm font-medium">{row.person.name}</p>
							<p class="text-muted-foreground truncate text-xs">{row.person.jobTitle || row.person.email}</p>
						</div>
					</div>
					<div class="flex flex-wrap items-center gap-1.5">
						{#if row.missingBreaks}<StatusBadge
								tone="warning"
								label={workspace.t('ui.ws.time.hint_breaks', { count: row.missingBreaks })}
							/>{/if}
						{#if row.absences}<StatusBadge
								tone="neutral"
								label={workspace.t('ui.ws.time.hint_absences', { count: row.absences })}
							/>{/if}
					</div>
					<p class="w-32 shrink-0 text-end whitespace-nowrap tabular-nums">
						<span class="text-sm font-medium">{formatMinutes(row.worked)}</span>
						<span class="ms-1.5 text-xs {row.balance < 0 ? 'text-red-700 dark:text-red-400' : 'text-muted-foreground'}">
							{formatMinutes(row.balance, true)}
						</span>
					</p>
					<div class="ms-auto flex min-w-48 shrink-0 items-center justify-end gap-2">
						<StatusBadge
							tone={row.week ? weekStatusTone[row.week.status] : 'neutral'}
							label={workspace.t(row.week ? workWeekStatusLabels[row.week.status] : 'ui.ws.time.week_open')}
						/>
						{#if row.week?.status === 'submitted'}
							{@const week = row.week}
							<Button
								variant="outline"
								size="sm"
								aria-label={workspace.t('ui.ws.time.approve', { name: row.person.name })}
								disabled={busy}
								onclick={() => act(() => model.approve(week))}
							>
								<Check />
								{workspace.t('ui.ws.time.approve_short')}
							</Button>
						{/if}
						{#if row.week}
							{@const week = row.week}
							<Button variant="ghost" size="sm" disabled={busy} onclick={() => act(() => model.handBack(week))}>
								{workspace.t('ui.ws.time.hand_back')}
							</Button>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{:else}<EmptyState icon={Users} title={workspace.t('ui.ws.time.team_empty')} />{/if}
</section>
