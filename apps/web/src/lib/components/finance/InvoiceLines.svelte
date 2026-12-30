<script lang="ts">
	import ListPlus from '@lucide/svelte/icons/list-plus';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';

	import MoneyInput from '#lib/components/common/MoneyInput.svelte';
	import type { Rappen } from '@clinks/domain/records';
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { lineNet } from '@clinks/domain/money';
	import { vatRates } from '@clinks/domain/invoices';
	import Choice from '#lib/components/common/Choice.svelte';
	import type { InvoiceEditorModel } from '#lib/features/finance/invoice-editor.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** The invoice's items: one compact card each, recipient and catalog suggestions, the totals below. */
	let { model }: { model: InvoiceEditorModel } = $props();
	const workspace = useWorkspace();
	let expanded = $state(false);
	const listId = $props.id();
	const limit = 2;
	const suggestions = $derived(model.suggestions);
	const visible = $derived(expanded ? suggestions : suggestions.slice(0, limit));
	const vatOptions = $derived(vatRates.map((rate) => ({ value: String(rate), label: workspace.i18n.percent(rate) })));
</script>

<section
	id="invoice-lines"
	class="bg-card grid scroll-mt-20 grid-cols-[minmax(0,1fr)] gap-2 rounded-[var(--detail-radius)] border p-3"
	aria-labelledby="inv-lines-title"
>
	<div class="flex flex-wrap items-center gap-1.5">
		<h2 id="inv-lines-title" class="flex items-center gap-2 text-sm font-semibold">
			<ListPlus class="size-4 shrink-0" aria-hidden="true" />{workspace.t('ui.ws.finance.lines')}
		</h2>
		{#if suggestions.length > limit}
			{@const hint = expanded
				? workspace.t('ui.ws.invoice.fewer_suggestions')
				: workspace.t('ui.ws.invoice.more_suggestions', { count: suggestions.length - limit })}
			<Button
				type="button"
				title={hint}
				aria-label={hint}
				variant="outline"
				size="sm"
				class="h-8 gap-0.5 px-1.5 text-xs tabular-nums pointer-coarse:min-h-11"
				aria-expanded={expanded}
				aria-controls={listId}
				onclick={() => (expanded = !expanded)}
			>
				{#if !expanded}+{suggestions.length - limit}{/if}
				<ChevronDown aria-hidden="true" class={expanded ? 'rotate-180' : ''} />
			</Button>
		{/if}
		<span class="text-primary ms-auto text-sm font-semibold tabular-nums">
			{workspace.i18n.money(model.totals.gross)}
		</span>
	</div>
	{#if model.fields.lines}<p class="text-destructive text-xs">{model.fields.lines}</p>{/if}

	{#if suggestions.length > 0}
		<ul id={listId} class="grid min-w-0 gap-1" aria-label={workspace.t('ui.ws.invoice.suggestions')}>
			{#each visible as suggestion, index (suggestion.line.description)}
				<li class="min-w-0 max-w-full">
					<button
						type="button"
						class="hover:bg-accent bg-muted/45 flex min-h-8 w-full min-w-0 items-center gap-2 rounded-md px-2 py-1 text-start text-xs pointer-coarse:min-h-11"
						aria-labelledby={listId + '-name-' + index}
						aria-describedby={listId + '-detail-' + index}
						onclick={() => model.addLine(suggestion.line)}
					>
						<Plus class="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
						<span class="grid min-w-0 flex-1 gap-0.5 wrap-anywhere">
							<span id={listId + '-name-' + index} class="font-medium">{suggestion.label}</span>
							<span id={listId + '-detail-' + index} class="text-muted-foreground grid gap-0.5 tabular-nums">
								<span class="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
									<span>
										{workspace.t(
											suggestion.unit === 'hour' ? 'ui.ws.invoice.suggested_hour' : 'ui.ws.invoice.suggested_unit',
											{ price: workspace.i18n.money(suggestion.line.unitPrice) },
										)}
									</span>
									<span>{workspace.t('ui.ws.invoice.vat')} {workspace.i18n.percent(suggestion.line.vatRate)}</span>
								</span>
								{#if suggestion.history}
									{@const h = suggestion.history}
									<span>
										{h.catalog
											? workspace.t('ui.ws.invoice.suggestion_tariff', { count: h.count })
											: workspace.t('ui.ws.invoice.suggestion_last', {
													count: h.count,
													date: workspace.i18n.date(h.last),
												})}
									</span>
								{/if}
							</span>
						</span>
					</button>
				</li>
			{/each}
		</ul>
	{/if}

	<ol class="grid gap-2.5">
		{#each model.lines as line, index (index)}
			<li
				class="bg-sunken @container/line grid gap-2 rounded-lg border p-3"
				aria-label={workspace.t('ui.ws.invoice.line_n', { n: index + 1 })}
			>
				{#if line.code}
					<!-- A tariff line: code, points and point value come from the catalog; only the quantity changes. -->
					<p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
						<span class="bg-background rounded border px-1.5 py-0.5 font-medium tabular-nums">
							{line.tariff} · {line.code}
						</span>
						{#if line.points !== undefined && line.pointValue !== undefined}
							<span class="text-muted-foreground tabular-nums">
								{workspace.t('ui.ws.physio_billing.points_times', {
									points: line.points,
									value: (line.pointValue / 1000).toFixed(2),
								})}
							</span>
						{/if}
						{#if line.date}<span class="text-muted-foreground">{workspace.i18n.date(line.date)}</span>{/if}
					</p>
				{/if}
				<div class="flex items-center gap-1.5">
					<Input
						bind:value={line.description}
						placeholder={workspace.t('ui.ws.planner.description')}
						aria-label={workspace.t('ui.ws.planner.description')}
						aria-invalid={!!model.fields[`lines.${index}.description`]}
						class="bg-field min-w-0 flex-1"
					/>
					<Button
						variant="ghost"
						size="icon-sm"
						class="text-muted-foreground hover:text-destructive shrink-0 pointer-coarse:size-11"
						onclick={() => model.removeLine(index)}
						aria-label={workspace.t('ui.ws.invoice.remove_line', { n: index + 1 })}
					>
						<X class="size-4" aria-hidden="true" />
					</Button>
				</div>
				<!-- Narrow: quantity and VAT side by side, the price below across the line, where «1’234.90» fits. -->
				<div class="grid grid-flow-dense grid-cols-2 gap-2 @min-[16.5rem]/line:grid-cols-[4.5rem_minmax(0,1fr)_6rem]">
					<label class="grid gap-1">
						<span class="text-muted-foreground text-[11px]">{workspace.t('ui.ws.invoice.quantity')}</span><Input
							type="number"
							step="0.25"
							min="0"
							class="bg-field text-right"
							bind:value={line.quantity}
						/>
					</label>
					<label class="col-span-2 grid gap-1 @min-[16.5rem]/line:col-span-1">
						<span class="text-muted-foreground text-[11px]">
							{workspace.t('ui.ws.finance.unit_price_chf')}
						</span><MoneyInput
							class="bg-field"
							readonly={!!line.code}
							bind:value={() => line.unitPrice as Rappen, (next) => (line.unitPrice = next ?? 0)}
						/>
					</label>
					<label class="grid gap-1">
						<span class="text-muted-foreground text-[11px]">{workspace.t('ui.ws.invoice.vat')}</span><Choice
							value={String(line.vatRate)}
							options={vatOptions}
							field={{ disabled: !!line.code, label: workspace.t('ui.ws.invoice.vat') }}
							onchange={(value) => model.setVat(index, value)}
						/>
					</label>
				</div>
				<p class="text-muted-foreground text-right text-xs tabular-nums">
					{workspace.t('ui.ws.invoice.amount')}
					<b class="text-foreground ml-1 font-semibold">{workspace.i18n.money(lineNet(line))}</b>
				</p>
			</li>
		{/each}
	</ol>

	<Button variant="outline" class="w-full border-dashed" onclick={() => model.addLine()}>
		<Plus class="size-4" aria-hidden="true" />{workspace.t('ui.ws.finance.add_line')}
	</Button>

	<dl class="grid gap-1 border-t pt-3 text-sm tabular-nums">
		<div class="flex justify-between">
			<dt class="text-muted-foreground">{workspace.t('ui.ws.invoice.net')}</dt>
			<dd>{workspace.i18n.money(model.totals.net)}</dd>
		</div>
		{#each model.totals.shares.filter((share) => share.rate > 0) as share (share.rate)}<div
				class="text-muted-foreground flex justify-between"
			>
				<dt>{workspace.t('ui.ws.invoice.vat')} {workspace.i18n.percent(share.rate)}</dt>
				<dd>{workspace.i18n.money(share.vat)}</dd>
			</div>{/each}
		<div class="flex justify-between font-semibold">
			<dt>{workspace.t('ui.ws.finance.gross')}</dt>
			<dd>{workspace.i18n.money(model.totals.gross)}</dd>
		</div>
	</dl>
</section>
