<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Download from '@lucide/svelte/icons/download';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Checkbox } from '@clinks/ui/components/ui/checkbox';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import { payrollColumns, type PayrollColumn, type TimeAccounts } from '#lib/features/time/time-accounts.svelte';
	import { formatMinutes } from '#lib/features/time/time-tracking.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Lohnexport: one month of approved weeks per person, as a CSV for the payroll program. */
	let { open = $bindable(false), accounts }: { open?: boolean; accounts: TimeAccounts } = $props();
	const workspace = useWorkspace();
	const payroll = $derived(accounts.payroll);
	const month = $derived(
		workspace.i18n.format(`${accounts.exportMonth.year}-${String(accounts.exportMonth.month).padStart(2, '0')}-01`, {
			month: 'long',
			year: 'numeric',
		}),
	);
	const columnLabels = {
		hours: 'ui.ws.time.export_group_hours',
		absences: 'ui.ws.time.export_group_absences',
		weekend: 'ui.ws.time.export_group_weekend',
		expenses: 'ui.ws.time.export_group_expenses',
	} as const satisfies Record<PayrollColumn, string>;
	const shows = (column: PayrollColumn) => accounts.columns.includes(column);
	const days = (value: number) => workspace.i18n.number(Math.round(value * 10) / 10);

	function toggle(column: PayrollColumn, on: boolean) {
		accounts.columns = on ? [...accounts.columns, column] : accounts.columns.filter((c) => c !== column);
	}
</script>

<Sheet.Root bind:open>
	<Sheet.Content closeLabel={workspace.t('ui.ws.close')} class="w-full data-[side=right]:sm:max-w-3xl">
		<Sheet.Header class="border-b">
			<Sheet.Title>{workspace.t('ui.ws.time.export_title')}</Sheet.Title>
			<Sheet.Description>{workspace.t('ui.ws.time.export_text')}</Sheet.Description>
		</Sheet.Header>
		<div class="grid content-start gap-6 overflow-y-auto px-4">
			<div class="flex flex-wrap items-center gap-2">
				<Button
					variant="outline"
					size="icon-sm"
					aria-label={workspace.t('ui.ws.time.export_prev')}
					onclick={() => accounts.shiftExportMonth(-1)}
				>
					<ChevronLeft />
				</Button>
				<p class="min-w-36 text-center font-medium capitalize" aria-live="polite">{month}</p>
				<Button
					variant="outline"
					size="icon-sm"
					aria-label={workspace.t('ui.ws.time.export_next')}
					onclick={() => accounts.shiftExportMonth(1)}
				>
					<ChevronRight />
				</Button>
			</div>

			{#if payroll.missing.length}
				<div
					role="status"
					class="flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
				>
					<TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
					<p>
						{workspace.t('ui.ws.time.export_missing', { names: payroll.missing.map((p) => p.name).join(', ') })}
					</p>
				</div>
			{/if}

			<fieldset class="grid gap-2">
				<legend class="mb-2 text-sm font-medium">{workspace.t('ui.ws.time.export_columns')}</legend>
				<div class="flex flex-wrap gap-x-6 gap-y-2">
					{#each payrollColumns as column (column)}
						<label class="flex items-center gap-2 text-sm">
							<Checkbox checked={shows(column)} onCheckedChange={(on) => toggle(column, on === true)} />
							{workspace.t(columnLabels[column])}
						</label>
					{/each}
				</div>
			</fieldset>

			<!-- Focusable so keyboard users can scroll a wide table. -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div class="overflow-x-auto" tabindex="0" role="region" aria-labelledby="time-payroll-caption">
				<table class="w-full text-sm">
					<caption id="time-payroll-caption" class="text-muted-foreground pb-2 text-start text-xs">
						{workspace.t('ui.ws.time.export_preview', { count: payroll.rows.length })}
					</caption>
					<thead>
						<tr class="text-muted-foreground border-b text-[11px] tracking-wider uppercase">
							<th class="py-2 pe-3 text-start font-medium">{workspace.t('ui.ws.time.export_col_person')}</th>
							{#if shows('hours')}
								<th class="py-2 pe-3 text-end font-medium">{workspace.t('ui.ws.time.export_col_hours')}</th>
								<th class="py-2 pe-3 text-end font-medium">{workspace.t('ui.ws.time.export_col_balance')}</th>
							{/if}
							{#if shows('absences')}
								<th class="py-2 pe-3 text-end font-medium">{workspace.t('ui.ws.time.export_col_sick')}</th>
								<th class="py-2 pe-3 text-end font-medium">{workspace.t('ui.ws.time.export_col_vacation')}</th>
								<th class="py-2 pe-3 text-end font-medium">{workspace.t('ui.ws.time.export_col_training')}</th>
							{/if}
							{#if shows('weekend')}<th class="py-2 pe-3 text-end font-medium">
									{workspace.t('ui.ws.time.export_col_weekend')}
								</th>{/if}
							{#if shows('expenses')}<th class="py-2 text-end font-medium">
									{workspace.t('ui.ws.time.export_col_expenses')}
								</th>{/if}
						</tr>
					</thead>
					<tbody>
						{#each payroll.rows as row (row.userId)}
							<tr class="border-b last:border-0">
								<th scope="row" class="py-2.5 pe-3 text-start font-medium">{row.person.name}</th>
								{#if shows('hours')}
									<td class="py-2.5 pe-3 text-end tabular-nums">{formatMinutes(row.minutes)}</td>
									<td class="py-2.5 pe-3 text-end tabular-nums">{formatMinutes(row.balance, true)}</td>
								{/if}
								{#if shows('absences')}
									<td class="py-2.5 pe-3 text-end tabular-nums">{days(row.sickDays)}</td>
									<td class="py-2.5 pe-3 text-end tabular-nums">{days(row.vacationDays)}</td>
									<td class="py-2.5 pe-3 text-end tabular-nums">{days(row.trainingDays)}</td>
								{/if}
								{#if shows('weekend')}<td class="py-2.5 pe-3 text-end tabular-nums">
										{formatMinutes(row.weekendMinutes)}
									</td>{/if}
								{#if shows('expenses')}<td class="py-2.5 text-end tabular-nums">
										{workspace.i18n.money(row.expenses)}
									</td>{/if}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.time.export_hint')}</p>
		</div>
		<Sheet.Footer class="flex-row justify-end border-t">
			<Button onclick={() => accounts.download()}><Download />{workspace.t('ui.ws.time.export_download')}</Button>
		</Sheet.Footer>
	</Sheet.Content>
</Sheet.Root>
