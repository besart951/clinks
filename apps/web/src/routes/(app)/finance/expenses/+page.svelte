<script lang="ts">
	import MoneyInput from '#lib/components/common/MoneyInput.svelte';
	import FileButton from '#lib/components/common/FileButton.svelte';
	import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
	import { confirmDiscard, type ConfirmRequest } from '#lib/state/confirmation';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import { onMount, tick } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import Paperclip from '@lucide/svelte/icons/paperclip';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import * as Table from '@clinks/ui/components/ui/table';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import AccessLabel from '#lib/components/common/AccessLabel.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import ModuleGate from '#lib/components/common/ModuleGate.svelte';
	import DocumentPreviewDialog from '#lib/components/documents/DocumentPreviewDialog.svelte';
	import FinanceNav from '#lib/components/finance/FinanceNav.svelte';
	import { ExpensesModel } from '#lib/features/finance/expenses.svelte';
	import { vatFromGross } from '@clinks/domain/money';
	import { expenseCategories, vatRates, type Expense } from '@clinks/domain/invoices';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const model = new ExpensesModel(workspace);
	const canWrite = $derived(workspace.session.can('finance.write'));
	let open = $state(false);
	let confirmation = $state<ConfirmRequest | null>(null);
	let previewDialog: DocumentPreviewDialog;
	onMount(() => {
		const stop = model.resource.connect();
		const stopShortcut = workspace.shortcuts.registerNewAction(() => canWrite && edit(null));
		return () => {
			stop();
			stopShortcut();
		};
	});

	function edit(expense: Expense | null) {
		model.start(expense);
		open = true;
	}

	function requestClose(next: boolean) {
		if (next || model.busy) return;
		if (model.dirty) confirmation = confirmDiscard(workspace, () => (open = false));
		else open = false;
	}

	async function reveal(expense: Expense) {
		model.resetFilters();
		await tick();
		const row = document.getElementById('expense-' + expense.id);
		row?.focus({ preventScroll: true });
		row?.scrollIntoView({ block: 'center' });
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const element = event.currentTarget as HTMLFormElement;
		if (await model.save()) open = false;
		else {
			await tick();
			element.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
		}
	}

	async function showReceipt(expense: Expense) {
		await previewDialog.show(() => model.receiptPreview(expense));
	}
</script>

<svelte:head><title>{workspace.t('ui.ws.finance.expenses')} · CLinks</title></svelte:head>

<ModuleGate module="finance" permission="finance.read">
	<PageHeader title={workspace.t('ui.ws.module.finance')}>
		{#snippet actions()}{#if canWrite}<Button onclick={() => edit(null)} aria-keyshortcuts="N">
					<Plus class="size-4" />{workspace.t('ui.ws.expense.new')}
				</Button>{:else}<AccessLabel access="view" />{/if}{/snippet}
	</PageHeader>
	<FinanceNav />
	<div class="mb-4 flex flex-wrap items-center gap-2">
		<Choice
			bind:value={model.status}
			onchange={() => model.dismissNotice()}
			field={{ class: 'w-full sm:w-40', label: workspace.t('ui.ws.status') }}
			options={[
				{ value: '', label: workspace.t('ui.ws.finance.all_statuses') },
				{ value: 'open', label: workspace.t('ui.ws.expense.status_open') },
				{ value: 'booked', label: workspace.t('ui.ws.expense.status_booked') },
			]}
		/>
		<Choice
			bind:value={model.category}
			onchange={() => model.dismissNotice()}
			field={{ class: 'w-full sm:w-48', label: workspace.t('ui.ws.expense.category') }}
			options={[
				{ value: '', label: workspace.t('ui.ws.expense.all_categories') },
				...expenseCategories.map((category) => ({
					value: category,
					label: workspace.t(`ui.ws.expense.category_${category}`),
				})),
			]}
		/>
		{#if model.status || model.category}
			<Button variant="ghost" size="sm" onclick={() => model.resetFilters()}>
				{workspace.t('ui.ws.filter.reset')}
			</Button>
		{/if}
		<p class="ml-auto text-sm font-semibold tabular-nums">
			{workspace.t('ui.ws.expense.total', { amount: workspace.i18n.money(model.total) })}
		</p>
	</div>
	<AsyncView resource={model.resource}>
		{@const hidden = model.hiddenExpense}
		{#if hidden}
			<div class="bg-muted mb-3 flex flex-wrap items-center gap-2 rounded-lg p-3 text-sm" role="status">
				<span class="min-w-0 flex-1 basis-56 wrap-anywhere">
					{workspace.t('ui.ws.expense.hidden', { name: hidden.description })}
				</span>
				<Button variant="outline" size="sm" onclick={() => reveal(hidden)}>
					{workspace.t('ui.ws.expense.reveal')}
				</Button>
			</div>
		{/if}
		{#if !model.rows.length}
			<EmptyState
				title={workspace.t(model.status || model.category ? 'ui.ws.expense.no_matches' : 'ui.ws.expense.empty')}
			/>
		{:else}
			<div class="@container bg-card rounded-[var(--detail-radius)] border">
				<Table.Root class="@max-[19rem]:block">
					<Table.Header class="sr-only @[19rem]:not-sr-only">
						<Table.Row>
							<Table.Head scope="col" class="hidden @[34rem]:table-cell">
								{workspace.t('ui.ws.calendar.date')}
							</Table.Head>
							<Table.Head scope="col">{workspace.t('ui.ws.planner.description')}</Table.Head>
							<Table.Head scope="col" class="hidden @[40rem]:table-cell">
								{workspace.t('ui.ws.expense.category')}
							</Table.Head>
							<Table.Head scope="col" class="text-right">{workspace.t('ui.ws.invoice.amount')}</Table.Head>
							<Table.Head scope="col" class="hidden text-right @[48rem]:table-cell">
								{workspace.t('ui.ws.expense.input_vat')}
							</Table.Head>
							<Table.Head scope="col" class="hidden @[34rem]:table-cell">{workspace.t('ui.ws.status')}</Table.Head>
							<Table.Head scope="col" class="w-10"><span class="sr-only">{workspace.t('ui.action')}</span></Table.Head>
						</Table.Row>
					</Table.Header>
					<Table.Body class="@max-[19rem]:block">
						{#each model.rows as expense (expense.id)}
							{@const category = workspace.t(`ui.ws.expense.category_${expense.category}`)}
							<Table.Row class="@max-[19rem]:grid @max-[19rem]:grid-cols-[minmax(0,1fr)_3rem]">
								<Table.Cell class="hidden @[34rem]:table-cell">{workspace.i18n.date(expense.date)}</Table.Cell>
								<Table.Cell class="whitespace-normal @max-[22rem]:pe-0 @max-[19rem]:pb-0 max-md:relative">
									{#if canWrite}
										<button
											id={'expense-' + expense.id}
											class="text-left font-medium wrap-anywhere hover:underline max-md:text-balance max-md:hyphens-auto focus-visible:underline max-md:after:absolute max-md:after:inset-0"
											onclick={() => edit(expense)}
										>
											{expense.description}
										</button>
									{:else}
										<p class="font-medium wrap-anywhere max-md:text-balance max-md:hyphens-auto">
											{expense.description}
										</p>
									{/if}
									<p class="text-muted-foreground mt-0.5 text-xs text-pretty wrap-anywhere">
										<span class="@[34rem]:hidden">{workspace.i18n.date(expense.date)} · </span>
										<span class="@[40rem]:hidden">
											<span>{category}</span>{#if expense.supplier}<span class="hidden @[28rem]:inline"> · </span>{/if}
										</span>{#if expense.supplier}<span class="block @[28rem]:inline">{expense.supplier}</span>{/if}
									</p>
								</Table.Cell>
								<Table.Cell class="hidden @[40rem]:table-cell">
									{category}
								</Table.Cell>
								<Table.Cell
									class="text-right font-semibold whitespace-nowrap tabular-nums @max-[22rem]:px-1 @max-[19rem]:col-start-1 @max-[19rem]:flex @max-[19rem]:flex-wrap @max-[19rem]:items-center @max-[19rem]:gap-x-2 @max-[19rem]:pt-1 @max-[19rem]:ps-2"
								>
									{workspace.i18n.money(expense.amount)}
									<span class="mt-1 block @max-[19rem]:mt-0 @[34rem]:hidden">
										<StatusBadge
											tone={expense.status === 'booked' ? null : 'warning'}
											label={workspace.t(`ui.ws.expense.status_${expense.status}`)}
										/>
									</span>
								</Table.Cell>
								<Table.Cell class="text-muted-foreground hidden text-right tabular-nums @[48rem]:table-cell">
									{workspace.i18n.money(vatFromGross(expense.amount, expense.vatRate))}
								</Table.Cell>
								<Table.Cell class="hidden @[34rem]:table-cell">
									<StatusBadge
										tone={expense.status === 'booked' ? null : 'warning'}
										label={workspace.t(`ui.ws.expense.status_${expense.status}`)}
									/>
								</Table.Cell>
								<Table.Cell
									class="@max-[22rem]:ps-0 @max-[22rem]:pe-1 @max-[19rem]:col-start-2 @max-[19rem]:row-start-1 @max-[19rem]:row-span-2"
								>
									<div class="flex flex-wrap items-center justify-end gap-1">
										{#if expense.receiptId}
											<Button
												variant="ghost"
												size="icon-xs"
												class="max-md:size-11 pointer-coarse:size-11"
												aria-label={workspace.t('ui.ws.expense.show_receipt')}
												title={workspace.t('ui.ws.expense.show_receipt')}
												onclick={() => showReceipt(expense)}
											>
												<Paperclip aria-hidden="true" class="size-3.5" />
											</Button>
										{/if}

										{#if canWrite}
											<DropdownMenu.Root>
												<DropdownMenu.Trigger>
													{#snippet child({ props })}<Button
															{...props}
															variant="ghost"
															size="icon-xs"
															class="max-md:size-11 pointer-coarse:size-11"
															aria-label={workspace.t('ui.ws.actions_for', { name: expense.description })}
														>
															<Ellipsis class="size-4" />
														</Button>{/snippet}
												</DropdownMenu.Trigger>
												<DropdownMenu.Content align="end">
													<DropdownMenu.Item onclick={() => edit(expense)}>
														{workspace.t('ui.ws.edit')}
													</DropdownMenu.Item>
													{#if expense.status === 'open'}<DropdownMenu.Item onclick={() => model.book(expense)}>
															{workspace.t('ui.ws.expense.book')}
														</DropdownMenu.Item>{/if}
													<DropdownMenu.Item variant="destructive" onclick={() => model.remove(expense)}>
														{workspace.t('ui.ws.delete')}
													</DropdownMenu.Item>
												</DropdownMenu.Content>
											</DropdownMenu.Root>
										{/if}
									</div>
								</Table.Cell>
							</Table.Row>
						{/each}
					</Table.Body>
				</Table.Root>
			</div>
		{/if}
	</AsyncView>
</ModuleGate>

<DocumentPreviewDialog bind:this={previewDialog} />
<Sheet.Root bind:open={() => open, requestClose}>
	<Sheet.Content closeLabel={workspace.t('ui.ws.close')} class="w-full overflow-y-auto sm:max-w-md">
		<Sheet.Header>
			<Sheet.Title>{model.editing ? workspace.t('ui.ws.expense.edit') : workspace.t('ui.ws.expense.new')}</Sheet.Title>
		</Sheet.Header>
		<form id="expense-form" class="px-4" onsubmit={submit} novalidate>
			<fieldset class="min-w-0 space-y-4" disabled={model.busy}>
				<legend class="sr-only">
					{model.editing ? workspace.t('ui.ws.expense.edit') : workspace.t('ui.ws.expense.new')}
				</legend>
				<div class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] items-start gap-3">
					<FormField id="e-date" label={workspace.t('ui.ws.calendar.date')} feedback={{ error: model.fields.date }}>
						<Input id="e-date" type="date" aria-invalid={!!model.fields.date} bind:value={model.value.date} />
					</FormField>
					<FormField
						id="e-amount"
						label={workspace.t('ui.ws.expense.amount_gross')}
						feedback={{ error: model.fields.amount }}
					>
						<MoneyInput id="e-amount" bind:value={model.amount} aria-invalid={!!model.fields.amount} />
					</FormField>
				</div>
				<FormField
					id="e-description"
					label={workspace.t('ui.ws.planner.description')}
					feedback={{ error: model.fields.description }}
				>
					<Input id="e-description" bind:value={model.value.description} aria-invalid={!!model.fields.description} />
				</FormField>
				<FormField id="e-supplier" label={workspace.t('ui.ws.expense.supplier')}>
					<Input id="e-supplier" bind:value={model.value.supplier} />
				</FormField>
				<div class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] items-start gap-3">
					<FormField id="e-category" label={workspace.t('ui.ws.expense.category')}>
						<Choice
							field={{ id: 'e-category' }}
							bind:value={model.value.category}
							options={expenseCategories.map((category) => ({
								value: category,
								label: workspace.t(`ui.ws.expense.category_${category}`),
							}))}
						/>
					</FormField>
					<FormField id="e-vat" label={workspace.t('ui.ws.invoice.vat')}>
						<Choice
							field={{ id: 'e-vat' }}
							value={String(model.value.vatRate)}
							options={vatRates.map((rate) => ({ value: String(rate), label: workspace.i18n.percent(rate) }))}
							onchange={(value) => model.setVat(value)}
						/>
					</FormField>
				</div>
				{#if model.receipt}
					<div class="space-y-1.5">
						<p class="text-sm font-medium">{workspace.t('ui.ws.expense.receipt')}</p>
						<div class="flex items-center gap-2">
							<span class="min-w-0 wrap-anywhere text-sm">{model.receipt.name}</span>
							<Button
								type="button"
								variant="ghost"
								size="sm"
								disabled={model.busy}
								onclick={() => (model.receipt = null)}
							>
								{workspace.t('ui.ws.expense.clear_receipt')}
							</Button>
						</div>
					</div>
				{:else}
					<FormField
						id="e-receipt"
						label={workspace.t('ui.ws.expense.receipt')}
						feedback={{ hint: model.value.receiptId ? workspace.t('ui.ws.expense.receipt_present') : undefined }}
					>
						<FileButton
							inputOptions={{ id: 'e-receipt', accept: 'image/*,application/pdf' }}
							label={workspace.t('ui.ws.expense.choose_receipt')}
							disabled={model.busy}
							onpick={(files) => (model.receipt = files[0] ?? null)}
						/>
					</FormField>
				{/if}
			</fieldset>
		</form>
		<Sheet.Footer class="flex-row flex-wrap justify-end">
			<Button variant="outline" disabled={model.busy} onclick={() => requestClose(false)}>
				{workspace.t('ui.ws.cancel')}
			</Button><Button type="submit" form="expense-form" disabled={model.busy}>
				{workspace.t('ui.save')}
			</Button>
		</Sheet.Footer>
	</Sheet.Content>
</Sheet.Root>
<ConfirmDialog bind:request={confirmation} />
