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
	const days = (value: number) => workspace.i18n.number(Math.round(value * 10) / 10);
	type Row = TimeAccounts['payroll']['rows'][number];
	// Keep the same order and formats in the full table and in the labelled mobile preview.
	const fields = [
		{ group: 'hours', label: 'ui.ws.time.export_col_hours', value: (row: Row) => formatMinutes(row.minutes) },
		{ group: 'hours', label: 'ui.ws.time.export_col_balance', value: (row: Row) => formatMinutes(row.balance, true) },
		{ group: 'absences', label: 'ui.ws.time.export_col_sick', value: (row: Row) => days(row.sickDays) },
		{ group: 'absences', label: 'ui.ws.time.export_col_vacation', value: (row: Row) => days(row.vacationDays) },
		{ group: 'absences', label: 'ui.ws.time.export_col_training', value: (row: Row) => days(row.trainingDays) },
		{
			group: 'weekend',
			label: 'ui.ws.time.export_col_weekend',
			value: (row: Row) => formatMinutes(row.weekendMinutes),
		},
		{
			group: 'expenses',
			label: 'ui.ws.time.export_col_expenses',
			value: (row: Row) => workspace.i18n.money(row.expenses),
		},
	] as const;
	const visible = $derived(fields.filter((field) => accounts.columns.includes(field.group)));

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
		<div class="grid min-w-0 auto-rows-max grid-cols-1 content-start gap-6 overflow-y-auto px-4">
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
							<Checkbox
								checked={accounts.columns.includes(column)}
								onCheckedChange={(on) => toggle(column, on === true)}
							/>
							{workspace.t(columnLabels[column])}
						</label>
					{/each}
				</div>
			</fieldset>

			<!-- Focusable so keyboard users can scroll a wide table. -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div class="@container min-w-0 overflow-x-auto" tabindex="0" role="region" aria-labelledby="time-payroll-caption">
				<table class="w-full text-sm @max-[44rem]:block">
					<caption id="time-payroll-caption" class="@max-[44rem]:block text-muted-foreground pb-2 text-start text-xs">
						{workspace.t('ui.ws.time.export_preview', { count: payroll.rows.length })}
					</caption>
					<thead class="@max-[44rem]:sr-only">
						<tr class="text-muted-foreground border-b text-xs">
							<th scope="col" class="py-2 pe-3 text-start font-medium">
								{workspace.t('ui.ws.time.export_col_person')}
							</th>
							{#each visible as field (field.label)}
								<th scope="col" class="py-2 pe-3 text-end font-medium last:pe-0">{workspace.t(field.label)}</th>
							{/each}
						</tr>
					</thead>
					<tbody class="@max-[44rem]:block">
						{#each payroll.rows as row (row.userId)}
							<tr
								class="border-b last:border-0 @max-[44rem]:grid @max-[44rem]:grid-cols-2 @max-[44rem]:gap-x-3 @max-[44rem]:gap-y-2 @max-[44rem]:py-3 @[30rem]:@max-[44rem]:grid-cols-3"
							>
								<th
									scope="row"
									class="col-span-full text-start font-medium wrap-anywhere @[44rem]:py-2.5 @[44rem]:pe-3"
								>
									{row.person.name}
								</th>
								{#each visible as field (field.label)}
									<td
										class="min-w-0 tabular-nums @max-[44rem]:wrap-anywhere @[44rem]:whitespace-nowrap @[44rem]:py-2.5 @[44rem]:pe-3 @[44rem]:text-end last:pe-0"
									>
										<span aria-hidden="true" class="block text-xs text-muted-foreground @[44rem]:hidden">
											{workspace.t(field.label)}
										</span>{field.value(row)}
									</td>
								{/each}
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
