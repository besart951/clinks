<script lang="ts">
	import { onMount } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import { timeOfDay } from '@clinks/domain/dates';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import ToggleChoice from '#lib/components/common/ToggleChoice.svelte';
	import TimeClock from './TimeClock.svelte';
	import TimeDay from './TimeDay.svelte';
	import TimeTeam from './TimeTeam.svelte';
	import TimeAccounts from './TimeAccounts.svelte';
	import TimeWeekList from './TimeWeekList.svelte';
	import { TimeTracking } from '#lib/features/time/time-tracking.svelte';
	import { TimeAccounts as Accounts } from '#lib/features/time/time-accounts.svelte';
	import { TargetTimes } from '#lib/features/time/target-times.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Zeiterfassung: one's own clock, week and day; approvers switch to the team's week. */
	const workspace = useWorkspace();
	const model = new TimeTracking(workspace);
	const accounts = new Accounts(model, workspace);
	const targets = new TargetTimes(workspace);
	const tabs = ['mine', 'accounts', 'team'] as const;
	let tab = $state<(typeof tabs)[number]>('mine'),
		dayOpen = $state(false);
	const wide = new MediaQuery('min-width: 64rem');
	const pending = $derived(model.team.filter((row) => row.week?.status === 'submitted').length);
	const status = $derived(
		model.running
			? workspace.t(model.clock === 'break' ? 'ui.ws.time.status_break' : 'ui.ws.time.status_work', {
					time: timeOfDay(model.running.startsAt),
				})
			: null,
	);

	onMount(() => {
		const disconnect = model.resource.connect();
		const disconnectTargets = targets.resource.connect();
		const timer = setInterval(() => (model.now = Date.now()), 1000);
		return () => {
			disconnect();
			disconnectTargets();
			clearInterval(timer);
		};
	});
</script>

<div class="mx-auto grid w-full max-w-6xl grid-cols-[minmax(0,1fr)] gap-6">
	<header class="flex flex-wrap items-center gap-3">
		<h1 class="text-lg leading-8 font-semibold tracking-tight">{workspace.t('ui.ws.time.title')}</h1>
		<!-- Only a running clock or a break is shown; being clocked out is the normal state. -->
		{#if status}
			<span class="text-muted-foreground inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs">
				<span
					class="size-1.5 rounded-full {model.clock === 'work'
						? 'animate-pulse bg-emerald-500 motion-reduce:animate-none'
						: 'bg-amber-500'}"
					aria-hidden="true"
				></span>
				{status}
			</span>
		{/if}
		<div class="ms-auto">
			<ToggleChoice
				choice={{
					id: 'time-tab',
					label: workspace.t('ui.ws.time.view'),
					look: 'segmented',
					quiet: true,
					options: [
						{ value: 'mine', label: workspace.t('ui.ws.time.tab_mine') },
						{ value: 'accounts', label: workspace.t('ui.ws.time.tab_accounts') },
						...(model.canApprove
							? [
									{
										value: 'team',
										label: pending
											? workspace.t('ui.ws.time.tab_team_open', { count: pending })
											: workspace.t('ui.ws.time.tab_team'),
									},
								]
							: []),
					],
				}}
				value={tab}
				onchange={(value) => (tab = tabs.find((t) => t === value) ?? 'mine')}
			/>
		</div>
	</header>

	<AsyncView resource={model.resource}>
		{#if tab === 'team' && model.canApprove}<TimeTeam {model} {accounts} {targets} />
		{:else if tab === 'accounts'}<TimeAccounts {model} {accounts} {targets} />
		{:else}
			<div class="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)]">
				<div class="grid gap-5 lg:sticky lg:top-4">
					<TimeClock {model} />
					<div class="border-t pt-4"><TimeWeekList {model} onpick={() => (dayOpen = !wide.current)} /></div>
				</div>
				<!-- Beside the week on a wide screen; on a phone a tapped day opens in a sheet instead of far below. -->
				{#if wide.current}<div class="min-w-0 border-s ps-8"><TimeDay {model} /></div>
				{:else}<Sheet.Root bind:open={dayOpen}>
						<!-- Named by the day's own heading, so the date is not announced twice. -->
						<Sheet.Content
							side="bottom"
							class="max-h-[92dvh] overflow-y-auto px-4 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
							aria-labelledby="time-day-sheet-title"
						>
							<TimeDay {model} titleId="time-day-sheet-title" />
						</Sheet.Content>
					</Sheet.Root>{/if}
			</div>
		{/if}
	</AsyncView>
</div>
