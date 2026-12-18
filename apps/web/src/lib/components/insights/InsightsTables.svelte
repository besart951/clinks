<script lang="ts">
	import CalendarClock from '@lucide/svelte/icons/calendar-clock';

	import Users from '@lucide/svelte/icons/users';

	import PersonAvatar from '#lib/components/common/PersonAvatar.svelte';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import type { Insights } from '#lib/features/insights/insights.svelte';
	import { formatMinutes } from '#lib/features/time/time-tracking.svelte';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** The two lists of the overview: utilization per person (approvers) and the overdue invoices. */
	let { model }: { model: Insights } = $props();
	const workspace = useWorkspace();
	const team = $derived(model.utilization);
	const late = $derived(model.overdue);
	/** Below this share of care time a person is marked. */
	const low = 0.75;
</script>

{#if model.showsTeam}
	<!-- On a phone a table keeps its columns and scrolls in its region; the fading edge says there is more. -->
	<section class="@container grid min-w-0 gap-3">
		<div class="flex flex-wrap items-baseline gap-x-3">
			<h2 id="insights-team" class="flex items-center gap-2 text-sm font-semibold">
				<Users aria-hidden="true" class="size-4 shrink-0" />{workspace.t('ui.ws.insights.utilization_title')}
			</h2>
			<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.insights.utilization_hint')}</p>
		</div>
		{#if team.length}
			<!-- Focusable so keyboard users can scroll a wide table. -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div
				class="overflow-x-auto [mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)] @2xl:[mask-image:none]"
				tabindex="0"
				role="region"
				aria-labelledby="insights-team"
			>
				<table class="w-full min-w-[34rem] text-sm">
					<thead>
						<tr class="text-muted-foreground border-b text-[11px] tracking-wider uppercase">
							<th class="py-2 pe-3 text-start font-medium">{workspace.t('ui.ws.insights.col_person')}</th>
							<th class="py-2 pe-3 text-start font-medium">{workspace.t('ui.ws.insights.col_ratio')}</th>
							<th class="py-2 pe-3 text-end font-medium">{workspace.t('ui.ws.insights.col_care')}</th>
							<th class="py-2 text-end font-medium">{workspace.t('ui.ws.insights.col_worked')}</th>
						</tr>
					</thead>
					<tbody>
						{#each team as row (row.userId)}
							<tr class="border-b last:border-0">
								<th scope="row" class="py-2.5 pe-3 text-start font-medium">
									<span class="flex items-center gap-2">
										<PersonAvatar person={row.person} size="sm" />{row.person.name}
									</span>
								</th>
								<td class="w-2/5 py-2.5 pe-3">
									{#if row.ratio === null}<span class="text-muted-foreground">
											{workspace.t('ui.ws.insights.no_time')}
										</span>
									{:else}
										<span class="flex items-center gap-3">
											<span class="bg-muted h-2 flex-1 overflow-hidden rounded-full" aria-hidden="true">
												<span
													class="block h-full rounded-full {row.ratio < low ? 'bg-amber-600' : 'bg-foreground'}"
													style:width="{Math.min(100, row.ratio * 100)}%"
												></span>
											</span>
											<span class="w-12 text-end font-medium tabular-nums">
												{workspace.i18n.percent(Math.round(row.ratio * 100) * 100)}
											</span>
										</span>
									{/if}
								</td>
								<td class="py-2.5 pe-3 text-end tabular-nums">{formatMinutes(row.care)}</td>
								<td class="text-muted-foreground py-2.5 text-end tabular-nums">{formatMinutes(row.worked)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{:else}<p class="text-muted-foreground text-sm">{workspace.t('ui.ws.insights.utilization_empty')}</p>{/if}
	</section>
{/if}

<section class="@container grid min-w-0 gap-3">
	<h2 id="insights-overdue" class="flex items-center gap-2 text-sm font-semibold">
		<CalendarClock aria-hidden="true" class="size-4 shrink-0" />{workspace.t('ui.ws.insights.overdue_title')}
	</h2>
	{#if late.length}
		<!-- Focusable so keyboard users can scroll a wide table. -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div
			class="overflow-x-auto [mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)] @2xl:[mask-image:none]"
			tabindex="0"
			role="region"
			aria-labelledby="insights-overdue"
		>
			<table class="w-full min-w-[34rem] text-sm">
				<thead>
					<tr class="text-muted-foreground border-b text-[11px] tracking-wider uppercase">
						<th class="py-2 pe-3 text-start font-medium">{workspace.t('ui.ws.insights.col_invoice')}</th>
						<th class="py-2 pe-3 text-start font-medium">{workspace.t('ui.ws.insights.col_party')}</th>
						<th class="py-2 pe-3 text-end font-medium">{workspace.t('ui.ws.insights.col_days')}</th>
						<th class="py-2 pe-3 text-end font-medium">{workspace.t('ui.ws.insights.col_amount')}</th>
						<th class="py-2 text-start font-medium">{workspace.t('ui.ws.insights.col_level')}</th>
					</tr>
				</thead>
				<tbody>
					{#each late.slice(0, 10) as row (row.invoice.id)}
						<tr class="border-b last:border-0">
							<th scope="row" class="py-2.5 pe-3 text-start font-medium whitespace-nowrap tabular-nums">
								<a class="underline-offset-4 hover:underline" href={href(`/finance/invoices/${row.invoice.id}`)}>
									{row.invoice.number}
								</a>
							</th>
							<td class="py-2.5 pe-3">{row.name}</td>
							<td class="py-2.5 pe-3 text-end tabular-nums">
								{workspace.t('ui.ws.insights.days', { count: row.days })}
							</td>
							<td class="py-2.5 pe-3 text-end font-medium tabular-nums">{workspace.i18n.money(row.balance)}</td>
							<td class="py-2.5">
								{#if row.invoice.reminderLevel > 0}<StatusBadge
										tone={row.invoice.reminderLevel > 1 ? 'danger' : 'warning'}
										label={workspace.t('ui.ws.insights.level', { level: row.invoice.reminderLevel })}
									/>{:else}<span class="text-muted-foreground">{workspace.t('ui.ws.insights.no_reminder')}</span>{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{:else}<p class="text-muted-foreground text-sm">{workspace.t('ui.ws.insights.overdue_empty')}</p>{/if}
</section>
