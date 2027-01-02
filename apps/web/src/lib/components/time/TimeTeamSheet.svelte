<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import { timeOfDay } from '@clinks/domain/dates';
	import type { CalendarDate } from '@clinks/domain/records';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import PersonAvatar from '#lib/components/common/PersonAvatar.svelte';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import StampLocationBadges from './StampLocationBadges.svelte';
	import { formatMinutes } from '#lib/features/time/time-format';
	import { type TeamWeek } from '#lib/features/time/time-data';
	import { type TimeTracking } from '#lib/features/time/time-tracking.svelte';
	import type { TimeAccounts } from '#lib/features/time/time-accounts.svelte';
	import TimeAccountForm from './TimeAccountForm.svelte';
	import { weekStatusTone, workDayKindLabels, workWeekStatusLabels } from '#lib/features/time/labels';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** One person's week for the approver: totals, every day with its times, and approve or hand back. */
	let {
		open = $bindable(false),
		row,
		tracking,
		review,
	}: {
		open?: boolean;
		row: (TeamWeek & { focusDate?: CalendarDate }) | null;
		tracking: {
			model: Pick<TimeTracking, 'blocksOf' | 'dayOf' | 'now' | 'balance' | 'week' | 'weekNumber'>;
			accounts: Pick<TimeAccounts, 'year' | 'ledgerOf' | 'vacationOf' | 'defaults' | 'saveAccount'>;
		};
		review: { busy: boolean; onapprove: (row: TeamWeek) => void; onhandback: (row: TeamWeek) => void };
	} = $props();
	const { model, accounts } = $derived(tracking);
	const { busy, onapprove, onhandback } = $derived(review);
	const workspace = useWorkspace();
	const uid = $props.id();
	function focusDay(event: Event) {
		if (!row?.focusDate) return;
		const item = document.getElementById(uid + '-' + row.focusDate);
		if (!item) return;
		event.preventDefault();
		item.focus({ preventScroll: true });
		item.scrollIntoView({ block: 'nearest' });
	}

	/** Monday to Friday always, the weekend only when something was recorded. */
	const days = $derived(
		row
			? model.week.filter(
					(date, index) => index < 5 || model.blocksOf(date, row.person.id).length || model.dayOf(date, row.person.id),
				)
			: [],
	);

	function summary(date: CalendarDate, person: TeamWeek['person']) {
		const blocks = model.blocksOf(date, person.id);
		const kind = model.dayOf(date, person.id)?.kind ?? 'work';
		const breaks = blocks
			.filter((b) => b.kind === 'break')
			.reduce((sum, b) => sum + ((b.endsAt ? Date.parse(b.endsAt) : model.now) - Date.parse(b.startsAt)) / 60000, 0);
		const last = blocks.at(-1);
		return {
			balance: model.balance(date, person.id),
			kind,
			stamped: blocks.filter(
				(b) => (b.startLat != null && b.startLng != null) || (b.endLat != null && b.endLng != null),
			),
			range: blocks.length
				? `${timeOfDay(blocks[0].startsAt)} – ${last?.endsAt ? timeOfDay(last.endsAt) : workspace.t('ui.ws.time.running')}`
				: '',
			breaks,
			notes: [...new Set(blocks.map((b) => b.note.trim()).filter(Boolean))].join(', '),
		};
	}
</script>

<Sheet.Root bind:open>
	<Sheet.Content
		onOpenAutoFocus={focusDay}
		closeLabel={workspace.t('ui.ws.close')}
		class="w-full data-[side=right]:sm:max-w-md"
	>
		{#if row}
			{@const person = row.person}
			<Sheet.Header class="flex-row items-center gap-3 border-b">
				<PersonAvatar {person} />
				<div class="min-w-0">
					<Sheet.Title class="truncate">{person.name}</Sheet.Title>
					<Sheet.Description>
						{[person.jobTitle, workspace.t('ui.ws.time.week', { number: model.weekNumber })]
							.filter(Boolean)
							.join(' · ')}
					</Sheet.Description>
				</div>
			</Sheet.Header>
			<div class="grid content-start gap-6 overflow-y-auto px-4">
				<dl class="bg-muted/50 grid grid-cols-3 gap-3 rounded-lg border px-4 py-3">
					<div>
						<dt class="text-muted-foreground text-xs">{workspace.t('ui.ws.time.col_worked')}</dt>
						<dd class="mt-0.5 text-sm font-semibold tabular-nums">{formatMinutes(row.worked)}</dd>
					</div>
					<div>
						<dt class="text-muted-foreground text-xs">{workspace.t('ui.ws.time.col_balance')}</dt>
						<dd
							class="mt-0.5 text-sm font-semibold tabular-nums {row.balance < 0
								? 'text-red-700 dark:text-red-400'
								: ''}"
						>
							{formatMinutes(row.balance, true)}
						</dd>
					</div>
					<div>
						<dt class="text-muted-foreground text-xs">{workspace.t('ui.ws.time.col_status')}</dt>
						<dd class="mt-0.5">
							<StatusBadge
								tone={row.week ? weekStatusTone[row.week.status] : null}
								label={workspace.t(row.week ? workWeekStatusLabels[row.week.status] : 'ui.ws.time.week_open')}
							/>
						</dd>
					</div>
				</dl>
				<section aria-labelledby="time-sheet-days">
					<h3 id="time-sheet-days" class="text-muted-foreground mb-2 text-xs font-medium tracking-wider uppercase">
						{workspace.t('ui.ws.time.sheet_days')}
					</h3>
					<ul class="divide-y border-y">
						{#each days as date (date)}
							{@const day = summary(date, person)}
							<li
								id={uid + '-' + date}
								tabindex="-1"
								aria-current={row.focusDate === date ? 'date' : undefined}
								class="flex items-start justify-between gap-4 py-3 text-sm aria-[current=date]:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
							>
								<div class="min-w-0">
									<p class="font-medium">
										{workspace.i18n.format(date, { weekday: 'short', day: 'numeric', month: 'short' })}
									</p>
									<p class="text-muted-foreground text-xs">
										{#if day.kind !== 'work'}
											{workspace.t(workDayKindLabels[day.kind])}
										{:else if day.range}
											{day.range} · {workspace.t('ui.ws.time.sheet_break', { time: formatMinutes(day.breaks) })}
										{:else}
											{workspace.t('ui.ws.time.sheet_day_empty')}
										{/if}
									</p>
									{#if day.notes}<p class="text-muted-foreground truncate text-xs">{day.notes}</p>{/if}
									{#if day.stamped.length}
										<ul class="mt-1.5 grid gap-1">
											{#each day.stamped as block (block.id)}
												<li class="flex flex-wrap items-center gap-1.5 text-xs">
													<span class="text-muted-foreground tabular-nums">
														{timeOfDay(block.startsAt)} – {block.endsAt
															? timeOfDay(block.endsAt)
															: workspace.t('ui.ws.time.running')}
													</span>
													<StampLocationBadges {block} />
												</li>
											{/each}
										</ul>
									{/if}
									{#if day.balance.missingBreak}
										<div class="mt-1">
											<StatusBadge tone="warning" label={workspace.t('ui.ws.time.break_short')} />
										</div>
									{/if}
								</div>
								<p class="shrink-0 text-end font-semibold tabular-nums">
									{day.balance.worked || day.balance.credited
										? formatMinutes(day.balance.worked + day.balance.credited)
										: '–'}
								</p>
							</li>
						{/each}
					</ul>
				</section>
				<section class="grid gap-3 pb-4" aria-labelledby="time-sheet-account">
					<h3 id="time-sheet-account" class="text-muted-foreground text-xs font-medium tracking-wider uppercase">
						{workspace.t('ui.ws.time.acc_form_title', { year: accounts.year })}
					</h3>
					<p class="text-sm">
						{workspace.t('ui.ws.time.acc_form_summary', {
							balance: formatMinutes(accounts.ledgerOf(person.id).balance, true),
							days: workspace.i18n.number(Math.round(accounts.vacationOf(person.id).left * 10) / 10),
						})}
					</p>
					{#key person.id}
						<TimeAccountForm
							initial={accounts.defaults(person.id)}
							onsave={(input) => accounts.saveAccount(person.id, input)}
						/>
					{/key}
				</section>
			</div>
			{#if row.week}
				<Sheet.Footer class="flex-row justify-end gap-2 border-t">
					<Button variant="outline" disabled={busy} onclick={() => onhandback(row)}>
						<RotateCcw />
						{workspace.t('ui.ws.time.hand_back')}
					</Button>
					{#if row.week.status === 'submitted'}
						<Button disabled={busy} onclick={() => onapprove(row)}>
							<Check />
							{workspace.t('ui.ws.time.approve_short')}
						</Button>
					{/if}
				</Sheet.Footer>
			{/if}
		{/if}
	</Sheet.Content>
</Sheet.Root>
