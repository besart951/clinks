<script lang="ts">
	import { onMount, tick } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import Eye from '@lucide/svelte/icons/eye';
	import Send from '@lucide/svelte/icons/send';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import CalendarCheck from '@lucide/svelte/icons/calendar-check';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import SettingsCard from '@clinks/ui/kit/SettingsCard.svelte';
	import InvoiceDocument from './InvoiceDocument.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import ContactPicker from '#lib/components/common/ContactPicker.svelte';
	import UnsavedChangesGuard from '#lib/components/common/UnsavedChangesGuard.svelte';
	import ModuleGate from '#lib/components/shell/ModuleGate.svelte';
	import { InvoiceEditorModel } from '#lib/features/finance/invoice-editor.svelte';
	import { lineNet } from '@clinks/domain/money';
	import { vatRates, physioServices } from '@clinks/domain/types';
	import type { AppointmentId, InvoiceId, PartyId } from '@clinks/domain/ids';
	import { href, navigate } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		id = null,
		partyId = null,
		appointmentId = null,
	}: { id?: InvoiceId | null; partyId?: PartyId | null; appointmentId?: AppointmentId | null } = $props();
	const workspace = useWorkspace();
	// svelte-ignore state_referenced_locally
	const model = new InvoiceEditorModel(workspace, id, { partyId, appointmentId });
	const vatOptions = $derived(vatRates.map((rate) => ({ value: String(rate), label: workspace.i18n.percent(rate) })));
	onMount(() => model.resource.connect());

	let editingPeriod = $state(false);
	let periodStart = $state<HTMLInputElement | null>(null);

	async function editPeriod() {
		editingPeriod = true;
		await tick();
		periodStart?.focus();
	}

	async function save(issue: boolean) {
		const saved = await model.save(issue);
		if (saved) await navigate(`/finance/invoices/${saved.id}`);
	}
</script>

<UnsavedChangesGuard dirty={model.dirty && !model.busy} />

<ModuleGate module="finance" permission="finance.write">
	<AsyncView resource={model.resource} skeleton="detail">
		{#snippet children(data)}
			{@const contact = data.contacts.find((row) => row.id === model.partyId) ?? null}
			<a
				class="text-muted-foreground hover:text-foreground inline-flex h-7 items-center gap-1 pr-2 text-[13px]"
				href={href('/finance')}
			>
				<ChevronLeft class="size-4" />{workspace.t('ui.ws.command.group_invoices')}
			</a>
			<header class="mt-2 mb-5 flex flex-wrap items-center gap-3">
				<h1 class="text-lg font-semibold">
					{data.invoice?.number ?? workspace.t('ui.ws.invoice.new_draft')}
				</h1>
				<span class="bg-muted text-muted-foreground inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs">
					<span class="bg-muted-foreground size-1.5 rounded-full"></span>{workspace.t('ui.ws.invoice.status.draft')}
				</span>
				<div class="ml-auto flex flex-wrap gap-2">
					<Button variant="outline" size="sm" onclick={() => workspace.platform.files.print()}>
						<Eye class="size-4" />{workspace.t('ui.ws.invoice.pdf_preview')}
					</Button>
					<Button variant="outline" size="sm" disabled={model.busy} onclick={() => save(false)}>
						{workspace.t('ui.ws.invoice.save_draft')}
					</Button>
					<Button size="sm" disabled={model.busy || !model.partyId} onclick={() => save(true)}>
						<Send class="size-4" />{workspace.t('ui.ws.invoice.issue')}
					</Button>
				</div>
			</header>
			<div class="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
				<div class="min-w-0 overflow-hidden rounded-xl border shadow-[var(--shadow-sm)]">
					{#if workspace.session.tenant}
						<InvoiceDocument
							invoice={model.preview(workspace.t('ui.ws.invoice.draft_number'))}
							recipient={contact?.billing ?? null}
							tenant={workspace.session.tenant}
						/>
					{/if}
				</div>
				<div class="grid gap-4">
					<SettingsCard card={{ title: workspace.t('ui.ws.invoice.edit_panel') }}>
						<div class="grid gap-3">
							<FormField id="inv-contact" label={workspace.t('ui.ws.finance.recipient')} error={model.fields.partyId}>
								<ContactPicker
									id="inv-contact"
									bind:value={model.partyId}
									contacts={data.contacts}
									allowEmpty={false}
									invalid={!!model.fields.partyId}
								/>
							</FormField>
							<div class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3">
								<FormField id="inv-date" label={workspace.t('ui.ws.finance.issue_date')}>
									<Input id="inv-date" type="date" bind:value={model.issueDate} />
								</FormField>
								<FormField id="inv-days" label={workspace.t('ui.ws.finance.payment_days')}>
									<Input id="inv-days" type="number" min="0" bind:value={model.paymentDays} />
								</FormField>
							</div>
							{#if editingPeriod || model.hasExplicitServicePeriod || model.fields.serviceFrom || model.fields.serviceTo}
								<div class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3">
									<FormField
										error={model.fields.serviceFrom}
										id="inv-from"
										label={workspace.t('ui.ws.invoice.service_from')}
									>
										<Input
											id="inv-from"
											bind:ref={periodStart}
											aria-invalid={!!model.fields.serviceFrom}
											type="date"
											value={model.serviceFrom}
											onchange={(event) => model.setService('from', event.currentTarget.value)}
										/>
									</FormField>
									<FormField id="inv-to" label={workspace.t('ui.ws.invoice.service_to')} error={model.fields.serviceTo}>
										<Input
											id="inv-to"
											type="date"
											value={model.serviceTo}
											aria-invalid={!!model.fields.serviceTo}
											onchange={(event) => model.setService('to', event.currentTarget.value)}
										/>
									</FormField>
								</div>
							{:else}
								<Button type="button" variant="ghost" size="sm" class="justify-self-start" onclick={editPeriod}>
									<CalendarCheck class="size-4" />{workspace.t('ui.ws.invoice.edit_service_period')}
								</Button>
							{/if}
						</div>
					</SettingsCard>

					<SettingsCard card={{ title: workspace.t('ui.ws.finance.lines') }}>
						{#snippet actions()}
							<span class="text-muted-foreground text-sm tabular-nums">{workspace.i18n.money(model.totals.gross)}</span>
						{/snippet}
						{#if model.fields.lines}<p class="text-destructive mb-2 text-xs">{model.fields.lines}</p>{/if}
						<div class="grid gap-2">
							{#each model.lines as line, index (index)}
								<div class="bg-sunken reveal-scope @container/line grid gap-2 rounded-lg border p-2.5">
									<Input
										bind:value={line.description}
										placeholder={workspace.t('ui.ws.planner.description')}
										aria-label={workspace.t('ui.ws.planner.description')}
										aria-invalid={!!model.fields[`lines.${index}.description`]}
										class="bg-field"
									/>
									<div class="grid grid-cols-2 gap-2 @min-[18rem]/line:grid-cols-[4.5rem_minmax(0,1fr)_6rem]">
										<label class="grid gap-1">
											<span class="text-muted-foreground text-[11px]">
												{workspace.t('ui.ws.invoice.quantity')}
											</span><Input
												type="number"
												step="0.25"
												min="0"
												class="bg-field text-right"
												bind:value={line.quantity}
											/>
										</label>
										<label class="grid gap-1">
											<span class="text-muted-foreground text-[11px]">
												{workspace.t('ui.ws.finance.unit_price_chf')}
											</span><Input
												inputmode="decimal"
												class="bg-field text-right"
												value={(line.unitPrice / 100).toFixed(2)}
												onchange={(event) => model.setPrice(index, event.currentTarget.value)}
											/>
										</label>
										<label class="grid gap-1">
											<span class="text-muted-foreground text-[11px]">{workspace.t('ui.ws.invoice.vat')}</span><Choice
												value={String(line.vatRate)}
												options={vatOptions}
												onchange={(value) => model.setVat(index, value)}
												label={workspace.t('ui.ws.invoice.vat')}
											/>
										</label>
									</div>
									<div class="flex items-center justify-end gap-2 text-sm">
										<b class="tabular-nums">{workspace.i18n.money(lineNet(line))}</b>
										<Button
											variant="ghost"
											size="icon-xs"
											class="reveal"
											onclick={() => model.removeLine(index)}
											aria-label={workspace.t('ui.ws.delete')}
										>
											<X class="size-3.5" />
										</Button>
									</div>
								</div>
							{/each}
							<div class="flex flex-wrap gap-2">
								<Button variant="outline" size="sm" class="flex-1" onclick={() => model.addLine()}>
									<Plus class="size-4" />{workspace.t('ui.ws.finance.add_line')}
								</Button>
								{#if workspace.session.hasModule('physio')}
									<DropdownMenu.Root>
										<DropdownMenu.Trigger>
											{#snippet child({ props })}<Button {...props} variant="outline" size="sm">
													{workspace.t('ui.ws.finance.add_tariff')}
												</Button>{/snippet}
										</DropdownMenu.Trigger>
										<DropdownMenu.Content align="end">
											{#each physioServices as service (service)}<DropdownMenu.Item
													onclick={() => model.addLine(model.tariffLine(service))}
												>
													{model.tariffLine(service).description}
												</DropdownMenu.Item>{/each}
										</DropdownMenu.Content>
									</DropdownMenu.Root>
								{/if}
							</div>
						</div>
						<dl class="mt-3 grid gap-1 border-t pt-3 text-sm tabular-nums">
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
					</SettingsCard>

					{#if model.partyId && model.unbilled.length > 0}
						<SettingsCard
							card={{
								title: workspace.t('ui.ws.finance.unbilled'),
								description: workspace.t('ui.ws.finance.unbilled_text'),
							}}
						>
							<ul class="grid gap-1 text-sm">
								{#each model.unbilled as appointment (appointment.id)}
									<li class="flex items-center gap-2">
										<CalendarCheck class="text-muted-foreground size-4" />
										<span class="flex-1">{workspace.i18n.dateTime(appointment.start)}</span>
										<Button
											variant="outline"
											size="xs"
											disabled={model.appointmentIds.includes(appointment.id)}
											onclick={() => model.addAppointment(appointment)}
										>
											{model.appointmentIds.includes(appointment.id)
												? workspace.t('ui.ws.finance.added')
												: workspace.t('ui.ws.finance.add')}
										</Button>
									</li>
								{/each}
							</ul>
						</SettingsCard>
					{/if}

					<!-- The card's title is the field's visible label. -->
					<SettingsCard card={{ title: workspace.t('ui.ws.finance.notes'), titleId: 'inv-notes-label' }}>
						<Textarea
							id="inv-notes"
							rows={3}
							class="bg-field"
							aria-labelledby="inv-notes-label"
							bind:value={model.notes}
						/>
					</SettingsCard>
				</div>
			</div>
		{/snippet}
	</AsyncView>
</ModuleGate>
