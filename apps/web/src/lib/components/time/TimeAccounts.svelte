<script lang="ts">
	import { addDays, isoWeek } from '@clinks/domain/dates';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import TargetTimeValue from './TargetTimeValue.svelte';
	import type { TargetTimes } from '#lib/features/time/target-times.svelte';
	import type { TimeAccounts } from '#lib/features/time/time-accounts.svelte';
	import { weekStatusTone, workWeekStatusLabels } from '#lib/features/time/labels';
	import { formatMinutes } from '#lib/features/time/time-format';
	import { type TimeTracking } from '#lib/features/time/time-tracking.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Konten: the year's balance by month and week, vacation left and the coming public holidays. */
	const workspace = useWorkspace();
	let { model, accounts, targets }: { model: TimeTracking; accounts: TimeAccounts; targets: TargetTimes } = $props();
	const me = $derived(workspace.session.user);
	const myTarget = $derived(
		me ? targets.of({ id: me.id, name: `${me.firstName} ${me.lastName}`.trim() || me.email }) : null,
	);
	const ledger = $derived(accounts.ledgerOf());
	const vacation = $derived(accounts.vacationOf());
	const holidays = $derived(accounts.upcomingHolidays());
	const thisMonth = $derived(Number(model.today.slice(5, 7)));
	// From the first month that counts to this one.
	const firstMonth = $derived(Number(ledger.weeks.at(-1)?.weekStart.slice(5, 7) ?? thisMonth));
	const months = $derived(
		ledger.months.filter((m) => m.month >= Math.min(firstMonth, thisMonth) && m.month <= thisMonth),
	);
	const peak = $derived(Math.max(60, ...months.map((m) => Math.abs(m.balance))));
	const days = (value: number) => workspace.i18n.number(Math.round(value * 10) / 10);
	const monthName = (month: number) =>
		workspace.i18n.format(`${accounts.year}-${String(month).padStart(2, '0')}-01`, { month: 'short' });
	const vacationTotal = $derived(
		Math.max(vacation.entitlement + vacation.carryover, vacation.taken + vacation.planned),
	);
</script>

<div class="grid grid-cols-[minmax(0,1fr)] gap-6">
	<dl class="grid grid-cols-2 gap-x-6 gap-y-4 border-b pb-6 md:grid-cols-4">
		<div>
			<dt class="text-muted-foreground text-xs font-medium tracking-wider uppercase">
				{workspace.t('ui.ws.time.acc_balance')}
			</dt>
			<dd class="mt-1 text-2xl font-semibold tabular-nums">{formatMinutes(ledger.balance, true)}</dd>
			<dd class="text-muted-foreground text-xs">
				{workspace.t('ui.ws.time.acc_balance_hint', { year: accounts.year })}
			</dd>
		</div>
		<div>
			<dt class="text-muted-foreground text-xs font-medium tracking-wider uppercase">
				{workspace.t('ui.ws.time.acc_vacation')}
			</dt>
			<dd class="mt-1 text-2xl font-semibold tabular-nums">
				{workspace.t('ui.ws.time.acc_days', { days: days(vacation.left) })}
			</dd>
			<dd class="text-muted-foreground text-xs">
				{workspace.t('ui.ws.time.acc_vacation_hint', {
					total: days(vacation.entitlement + vacation.carryover),
					planned: days(vacation.planned),
				})}
			</dd>
		</div>
		<div>
			<dt class="text-muted-foreground text-xs font-medium tracking-wider uppercase">
				{workspace.t('ui.ws.time.acc_compensated')}
			</dt>
			<dd class="mt-1 text-2xl font-semibold tabular-nums">{formatMinutes(-ledger.compensated)}</dd>
		</div>
		<div>
			<dt class="text-muted-foreground text-xs font-medium tracking-wider uppercase">
				{workspace.t('ui.ws.time.acc_target')}
			</dt>
			<dd class="mt-1 text-2xl font-semibold tabular-nums">{formatMinutes(accounts.monthTarget)}</dd>
			<dd class="text-muted-foreground text-xs">{monthName(thisMonth)} {accounts.year}</dd>
			{#if myTarget}<dd class="text-muted-foreground mt-1 text-xs">
					<!-- One's own workload: set by someone who manages the team, so text with the reason. -->
					<TargetTimeValue
						target={myTarget}
						access={targets.access(myTarget)}
						onsave={(minutes, from) => targets.save(myTarget, minutes, from)}
					/>
				</dd>{/if}
		</div>
	</dl>

	<div class="grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
		<section class="grid min-w-0 gap-4" aria-labelledby="time-acc-months">
			<div class="flex flex-wrap items-baseline gap-x-3">
				<h2 id="time-acc-months" class="text-base font-semibold">{workspace.t('ui.ws.time.acc_months')}</h2>
				<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.time.acc_months_hint')}</p>
			</div>
			<ol class="flex items-stretch gap-2" aria-label={workspace.t('ui.ws.time.acc_months')}>
				{#each months as month (month.month)}
					<li class="grid min-w-0 flex-1 justify-items-center gap-1 text-xs">
						<div class="grid h-28 w-full grid-rows-[1fr_1px_1fr]" aria-hidden="true">
							<div class="flex items-end justify-center">
								{#if month.balance > 0}<span
										class="bg-foreground w-full max-w-8 rounded-t"
										style:height="{(month.balance / peak) * 100}%"
									></span>{/if}
							</div>
							<div class="bg-border"></div>
							<div class="flex items-start justify-center">
								{#if month.balance < 0}<span
										class="w-full max-w-8 rounded-b bg-amber-600"
										style:height="{(-month.balance / peak) * 100}%"
									></span>{/if}
							</div>
						</div>
						<span class="font-medium tabular-nums">{formatMinutes(month.balance, true)}</span>
						<span class="text-muted-foreground">{monthName(month.month)}</span>
					</li>
				{/each}
			</ol>
			<!-- Focusable so keyboard users can scroll a wide table. -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div class="overflow-x-auto" tabindex="0" role="region" aria-labelledby="time-acc-weeks">
				<table class="w-full text-sm">
					<caption id="time-acc-weeks" class="text-muted-foreground pb-2 text-start text-xs">
						{workspace.t('ui.ws.time.acc_weeks')}
					</caption>
					<thead>
						<tr class="text-muted-foreground border-b text-start text-[11px] tracking-wider uppercase">
							<th class="py-2 pe-3 text-start font-medium">{workspace.t('ui.ws.time.acc_week')}</th>
							<th class="py-2 pe-3 text-end font-medium">{workspace.t('ui.ws.time.col_worked')}</th>
							<th class="py-2 pe-3 text-end font-medium">{workspace.t('ui.ws.time.acc_week_target')}</th>
							<th class="py-2 pe-3 text-end font-medium">{workspace.t('ui.ws.time.col_balance')}</th>
							<th class="py-2 text-start font-medium">{workspace.t('ui.ws.time.col_status')}</th>
						</tr>
					</thead>
					<tbody>
						{#each ledger.weeks.slice(0, 6) as week (week.weekStart)}
							{@const state = model.weekOf(week.weekStart)}
							<tr class="border-b last:border-0">
								<th scope="row" class="py-2.5 pe-3 text-start font-medium">
									{workspace.t('ui.ws.time.week', { number: isoWeek(week.weekStart) })}
									<span class="text-muted-foreground block text-xs font-normal">
										{workspace.i18n.format(week.weekStart, { day: 'numeric', month: 'numeric' })} –
										{workspace.i18n.format(addDays(week.weekStart, 6), { day: 'numeric', month: 'numeric' })}
									</span>
								</th>
								<td class="py-2.5 pe-3 text-end tabular-nums">{formatMinutes(week.worked)}</td>
								<td class="text-muted-foreground py-2.5 pe-3 text-end tabular-nums">{formatMinutes(week.target)}</td>
								<td class="py-2.5 pe-3 text-end font-medium tabular-nums">{formatMinutes(week.balance, true)}</td>
								<td class="py-2.5">
									<StatusBadge
										tone={state ? weekStatusTone[state.status] : null}
										label={workspace.t(state ? workWeekStatusLabels[state.status] : 'ui.ws.time.week_open')}
									/>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>

		<div class="grid min-w-0 gap-8">
			<section class="grid gap-3" aria-labelledby="time-acc-vacation">
				<h2 id="time-acc-vacation" class="text-base font-semibold">{workspace.t('ui.ws.time.acc_vacation_title')}</h2>
				<div
					class="flex h-2.5 gap-0.5 overflow-hidden rounded-full"
					role="img"
					aria-label={workspace.t('ui.ws.time.acc_vacation_bar', {
						taken: days(vacation.taken),
						planned: days(vacation.planned),
						left: days(vacation.left),
					})}
				>
					<span class="bg-foreground" style:flex-grow={vacation.taken / vacationTotal}></span>
					<span class="bg-muted-foreground/60" style:flex-grow={vacation.planned / vacationTotal}></span>
					<span class="bg-muted" style:flex-grow={Math.max(0, vacation.left) / vacationTotal}></span>
				</div>
				<dl class="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
					<dt class="text-muted-foreground">{workspace.t('ui.ws.time.acc_entitlement', { year: accounts.year })}</dt>
					<dd class="text-end tabular-nums">
						{workspace.t('ui.ws.time.acc_days', { days: days(vacation.entitlement) })}
					</dd>
					<dt class="text-muted-foreground">{workspace.t('ui.ws.time.acc_carryover')}</dt>
					<dd class="text-end tabular-nums">
						{workspace.t('ui.ws.time.acc_days', { days: days(vacation.carryover) })}
					</dd>
					<dt class="text-muted-foreground flex items-center gap-2">
						<span class="bg-foreground size-2 rounded-full" aria-hidden="true"></span>{workspace.t(
							'ui.ws.time.acc_taken',
						)}
					</dt>
					<dd class="text-end tabular-nums">{workspace.t('ui.ws.time.acc_days', { days: days(vacation.taken) })}</dd>
					<dt class="text-muted-foreground flex items-center gap-2">
						<span class="bg-muted-foreground/60 size-2 rounded-full" aria-hidden="true"></span>{workspace.t(
							'ui.ws.time.acc_planned',
						)}
					</dt>
					<dd class="text-end tabular-nums">{workspace.t('ui.ws.time.acc_days', { days: days(vacation.planned) })}</dd>
					<dt class="font-medium">{workspace.t('ui.ws.time.acc_left')}</dt>
					<dd class="text-end font-medium tabular-nums">
						{workspace.t('ui.ws.time.acc_days', { days: days(vacation.left) })}
					</dd>
				</dl>
			</section>

			<section class="grid gap-2" aria-labelledby="time-acc-holidays">
				<div class="flex flex-wrap items-center gap-2">
					<h2 id="time-acc-holidays" class="flex-1 text-base font-semibold">
						{workspace.t('ui.ws.time.acc_holidays')}
					</h2>
					{#if accounts.canton}<span class="text-muted-foreground rounded-full border px-2.5 py-0.5 text-xs">
							{workspace.t('ui.ws.time.acc_canton', { canton: accounts.canton })}
						</span>{/if}
				</div>
				{#if accounts.canton}
					<ul class="divide-y text-sm">
						{#each holidays as holiday (holiday.date)}
							<li class="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2 py-2">
								<span class="text-muted-foreground tabular-nums">
									{workspace.i18n.format(holiday.date, { weekday: 'short', day: 'numeric', month: 'numeric' })}
								</span>
								<span>{holiday.label}</span>
							</li>
						{/each}
					</ul>
					<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.time.acc_holidays_hint')}</p>
				{:else}
					<p class="text-muted-foreground text-sm">{workspace.t('ui.ws.time.acc_no_canton')}</p>
				{/if}
			</section>
		</div>
	</div>
</div>
