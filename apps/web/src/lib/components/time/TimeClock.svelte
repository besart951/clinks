<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import { Progress } from '@clinks/ui/components/ui/progress';
	import { formatClock, formatMinutes } from '#lib/features/time/time-format';
	import { type TimeTracking } from '#lib/features/time/time-tracking.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Today's clock: worked time, the gap to the plan and the two buttons that matter. */
	let { model }: { model: TimeTracking } = $props();
	const workspace = useWorkspace();
	let busy = $state(false);
	const target = $derived(model.balance(model.today).target);
	const worked = $derived(model.todaySeconds / 60);
	const left = $derived(target - worked);

	async function run(action: () => Promise<void>) {
		busy = true;
		try {
			await action();
		} finally {
			busy = false;
		}
	}
</script>

<section class="mobile-panel grid gap-3 max-md:p-4" aria-labelledby="time-today">
	<div class="flex items-baseline justify-between gap-2">
		<h2 id="time-today" class="text-sm font-semibold">{workspace.t('ui.ws.time.today')}</h2>
		<span class="text-muted-foreground text-xs">
			{workspace.i18n.format(model.today, { weekday: 'long', day: 'numeric', month: 'long' })}
		</span>
	</div>
	<p class="text-4xl font-semibold tracking-tight tabular-nums" aria-live="off">{formatClock(model.todaySeconds)}</p>
	<p class="text-muted-foreground text-xs tabular-nums">
		{#if target === 0}{workspace.t('ui.ws.time.no_target')}
		{:else if left > 0}{workspace.t('ui.ws.time.target_left', {
				target: formatMinutes(target),
				left: formatMinutes(left),
			})}
		{:else}{workspace.t('ui.ws.time.target_reached', { target: formatMinutes(target) })}
			<span class="font-medium text-emerald-700 dark:text-emerald-400">{formatMinutes(-left, true)}</span>{/if}
	</p>
	{#if target > 0}<Progress
			value={Math.min(worked, target)}
			max={target}
			aria-label={workspace.t('ui.ws.time.progress_label')}
			class="[&>[data-slot=progress-indicator]]:bg-foreground"
		/>{/if}
	<div class="grid grid-cols-2 gap-2">
		{#if model.clock === 'off'}
			<Button class="col-span-2 h-11" disabled={busy} onclick={() => run(() => model.timer.clockIn())}>
				{workspace.t('ui.ws.time.clock_in')}
			</Button>
		{:else}
			{#if model.clock === 'work'}<Button
					variant="outline"
					class="h-11"
					disabled={busy}
					onclick={() => run(() => model.timer.startBreak())}
				>
					{workspace.t('ui.ws.time.break')}
				</Button>
			{:else}<Button variant="outline" class="h-11" disabled={busy} onclick={() => run(() => model.timer.resume())}>
					{workspace.t('ui.ws.time.resume')}
				</Button>{/if}
			<Button class="h-11" disabled={busy} onclick={() => run(() => model.timer.clockOut())}>
				{workspace.t('ui.ws.time.clock_out')}
			</Button>
		{/if}
	</div>
	<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.time.stamp_location_hint')}</p>
</section>
