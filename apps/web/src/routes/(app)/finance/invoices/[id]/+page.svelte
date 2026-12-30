<script lang="ts">
	import ReceiptText from '@lucide/svelte/icons/receipt-text';

	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import Printer from '@lucide/svelte/icons/printer';
	import FileDown from '@lucide/svelte/icons/file-down';
	import Lock from '@lucide/svelte/icons/lock';
	import Send from '@lucide/svelte/icons/send';
	import Banknote from '@lucide/svelte/icons/banknote';
	import BellRing from '@lucide/svelte/icons/bell-ring';
	import Pencil from '@lucide/svelte/icons/pencil';
	import DetailMenu from '#lib/components/kit/DetailMenu.svelte';
	import * as Card from '@clinks/ui/components/ui/card';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import * as Tabs from '@clinks/ui/components/ui/tabs';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import DetailHeader from '#lib/components/kit/DetailHeader.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
	import { type ConfirmRequest } from '#lib/state/confirmation';
	import { invoiceTone } from '#lib/components/common/tones';
	import CommentThread from '#lib/components/collaboration/CommentThread.svelte';
	import AttachmentPanel from '#lib/components/collaboration/AttachmentPanel.svelte';
	import ObjectTimeline from '#lib/components/collaboration/ObjectTimeline.svelte';
	import ModuleGate from '#lib/components/common/ModuleGate.svelte';
	import InvoiceDocument from '#lib/components/finance/InvoiceDocument.svelte';
	import InvoiceSendDialog from '#lib/components/finance/InvoiceSendDialog.svelte';
	import InvoiceSendLog from '#lib/components/finance/InvoiceSendLog.svelte';
	import PhysioBillingPanel from '#lib/components/physio-billing/PhysioBillingPanel.svelte';
	import { InvoiceSendModel } from '#lib/features/finance/invoice-send.svelte';
	import { InvoiceDetailModel } from '#lib/features/finance/invoice-detail.svelte';
	import { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import { today } from '@clinks/domain/dates';
	import type { InvoiceId } from '@clinks/domain/ids';
	import { href, navigate } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const model = new InvoiceDetailModel(workspace, page.params.id as InvoiceId);
	const sending = new InvoiceSendModel(workspace, page.params.id as InvoiceId);
	const people = new PeopleDirectory(workspace);
	const canWrite = $derived(workspace.session.can('finance.write'));
	let paymentOpen = $state(false);
	let paymentAmount = $state('');
	let paymentDate = $state(today());
	let confirm = $state<ConfirmRequest | null>(null);

	onMount(() => model.resource.connect());
	onMount(() => model.day.connect());

	function openPayment() {
		paymentAmount = ((model.totals?.balance ?? 0) / 100).toFixed(2);
		paymentDate = today();
		paymentOpen = true;
	}

	async function savePayment(event: SubmitEvent) {
		event.preventDefault();
		const amount = Math.round(Number(paymentAmount.replace(',', '.')) * 100);
		if (!amount) return;
		if (await model.recordPayment(amount, paymentDate)) paymentOpen = false;
	}

	function askCancel() {
		confirm = {
			title: workspace.t('ui.ws.invoice.cancel_title'),
			description: workspace.t('ui.ws.invoice.cancel_text'),
			confirmLabel: workspace.t('ui.ws.invoice.cancel_action'),
			destructive: true,
			onConfirm: () => model.cancel().then(() => undefined),
		};
	}

	async function duplicate() {
		const copy = await model.duplicate();
		if (copy) await navigate(`/finance/invoices/${copy.id}/edit`);
	}

	async function remove() {
		if (await model.remove()) await navigate('/finance');
	}
</script>

<svelte:head>
	<title>{model.resource.data?.invoice.number ?? workspace.t('ui.ws.module.finance')} · CLinks</title>
</svelte:head>

<ModuleGate module="finance" permission="finance.read">
	<AsyncView resource={model.resource} skeleton="detail">
		{#snippet children({ invoice, contact })}
			{@const totals = model.totals!}
			{@const status = model.status}
			{@const canSend = canWrite && invoice.status !== 'draft' && invoice.status !== 'cancelled'}
			{@const restrictionId = canSend && model.deliveryBlocked ? 'invoice-intermediary' : undefined}
			<div class="print:hidden">
				<DetailHeader
					header={{
						title: workspace.t('ui.ws.invoice.document', {
							number: invoice.number || workspace.t('ui.ws.invoice.awaiting_number'),
						}),
						back: { label: workspace.t('ui.ws.module.finance'), path: '/finance' },
					}}
				>
					{#snippet actions()}
						<StatusBadge tone={invoiceTone[status]} label={workspace.t(`ui.ws.invoice.status.${status}`)} />
						{#if canWrite && invoice.status === 'draft'}
							<Button variant="outline" href={href(`/finance/invoices/${invoice.id}/edit`)}>
								<Pencil class="size-4" />{workspace.t('ui.ws.edit')}
							</Button>
							<Button onclick={() => model.issue()}>{workspace.t('ui.ws.invoice.issue')}</Button>
						{/if}
						{#if canWrite && ['open', 'partially_paid', 'overdue', 'reminded'].includes(status)}
							<Button variant="outline" onclick={openPayment}>
								<Banknote class="size-4" />{workspace.t('ui.ws.invoice.record_payment')}
							</Button>
							{#if model.nextReminder?.due}<Button
									disabled={model.deliveryBlocked}
									aria-describedby={restrictionId}
									variant="outline"
									onclick={() =>
										sending.show(contact?.billing ?? null, {
											level: model.nextReminder!.level,
											fee: model.nextReminder!.step.fee,
											dueDate: model.nextReminder!.dueDate,
										})}
								>
									<BellRing class="size-4" />{workspace.t('ui.ws.invoice.send_reminder', {
										level: model.nextReminder.level,
									})}
								</Button>{/if}
						{/if}
						{#if canSend}<Button
								disabled={model.deliveryBlocked}
								aria-describedby={restrictionId}
								onclick={() => sending.show(contact?.billing ?? null)}
							>
								<Send class="size-4" />{workspace.t('ui.ws.invoice.send')}
							</Button>{/if}
						{#if invoice.documentId}<Button
								variant="outline"
								onclick={() => workspace.run(() => workspace.invoiceFiles.save(invoice))}
							>
								<FileDown class="size-4" />{workspace.t('ui.ws.invoice.download_pdf')}
							</Button>{:else}<Button
								variant="outline"
								disabled={!invoice.number}
								onclick={() => workspace.platform.files.print()}
							>
								<Printer class="size-4" />{workspace.t('ui.ws.invoice.print')}
							</Button>{/if}
					{/snippet}
					{#snippet menu()}
						<DetailMenu hasActions={canWrite} variant="outline">
							{#if canWrite}
								<DropdownMenu.Item onclick={duplicate}>{workspace.t('ui.ws.campaign.duplicate')}</DropdownMenu.Item>
								{#if invoice.status !== 'draft' && invoice.status !== 'cancelled'}<DropdownMenu.Item
										variant="destructive"
										onclick={askCancel}
									>
										{workspace.t('ui.ws.invoice.cancel_action')}
									</DropdownMenu.Item>{/if}
								{#if invoice.status === 'draft'}<DropdownMenu.Item variant="destructive" onclick={remove}>
										{workspace.t('ui.ws.delete')}
									</DropdownMenu.Item>{/if}
							{/if}
						</DetailMenu>
					{/snippet}
				</DetailHeader>
				{#if restrictionId}
					<p id={restrictionId} class="text-muted-foreground text-sm [margin-block-end:var(--detail-gap)]">
						{workspace.t('error.ws.physio.intermediary_needed')}
					</p>
				{/if}
			</div>
			<div class="grid min-w-0 grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_22rem] print:block">
				<div
					class="overflow-x-auto rounded-xl border bg-zinc-100 p-2 sm:p-6 print:border-0 print:bg-white print:p-0 dark:bg-zinc-900"
				>
					{#if workspace.session.tenant}<InvoiceDocument
							{invoice}
							recipient={contact?.billing ?? null}
							tenant={workspace.session.tenant}
						/>{/if}
				</div>
				<div class="contents xl:grid xl:min-w-0 xl:content-start xl:gap-3 print:hidden">
					{#if invoice.physioCase}
						<PhysioBillingPanel {invoice} sent={(sending.history.data ?? []).length > 0} />
					{/if}
					<Card.Root size="sm" class="order-first min-w-0 rounded-[var(--detail-radius)] border ring-0 xl:order-none">
						<Card.Header>
							<Card.Title>
								<h2 class="flex items-center gap-2 text-sm font-semibold">
									<ReceiptText aria-hidden="true" class="size-4" />{workspace.t('ui.ws.invoice.overview')}
								</h2>
							</Card.Title>
						</Card.Header>
						<Card.Content>
							<dl class="space-y-1.5 text-[13px]">
								<div class="flex justify-between gap-2">
									<dt class="text-muted-foreground">{workspace.t('ui.ws.finance.recipient')}</dt>
									<dd class="min-w-0 text-end">
										{#if contact}<a
												class="font-medium [overflow-wrap:anywhere] hover:underline"
												href={href(`/contacts/${contact.id}`)}
											>
												{contact.name}
											</a>{:else}—{/if}
									</dd>
								</div>
								{#if status !== 'draft' && status !== 'cancelled'}
									<div class="flex flex-wrap justify-between gap-2">
										<dt class="text-muted-foreground">{workspace.t('ui.ws.finance.due_date')}</dt>
										<dd>
											<time
												datetime={invoice.dueDate}
												class="font-medium tabular-nums {status === 'overdue' ? 'text-destructive' : ''}"
											>
												{workspace.i18n.date(invoice.dueDate)}
											</time>
										</dd>
									</div>
								{/if}
								<div class="flex justify-between items-baseline gap-2 text-sm font-semibold">
									<dt>{workspace.t('ui.ws.finance.balance')}</dt>
									<dd class="text-base tabular-nums">{workspace.i18n.money(Math.max(totals.balance, 0))}</dd>
								</div>
								<div class="flex justify-between gap-2">
									<dt class="text-muted-foreground">{workspace.t('ui.ws.invoice.total')}</dt>
									<dd class="tabular-nums">{workspace.i18n.money(totals.gross)}</dd>
								</div>
								<div class="flex justify-between gap-2">
									<dt class="text-muted-foreground">{workspace.t('ui.ws.invoice.paid')}</dt>
									<dd class="tabular-nums">{workspace.i18n.money(totals.paid)}</dd>
								</div>
								{#if totals.fees > 0}<div class="flex justify-between gap-2">
										<dt class="text-muted-foreground">{workspace.t('ui.ws.invoice.reminder_fees')}</dt>
										<dd class="tabular-nums">{workspace.i18n.money(totals.fees)}</dd>
									</div>{/if}

								{#if invoice.status !== 'draft'}<div class="flex justify-between gap-2">
										<dt class="text-muted-foreground">{workspace.t('ui.ws.invoice.archive')}</dt>
										<dd class="text-right">
											{#if invoice.pdfSha256}<span class="inline-flex items-center gap-1">
													<Lock class="size-3.5" aria-hidden="true" />{workspace.t('ui.ws.invoice.archived')}
												</span><span
													class="text-muted-foreground block font-mono text-[11px]"
													title={workspace.t('ui.ws.invoice.checksum', { sha: invoice.pdfSha256 })}
												>
													SHA-256 {invoice.pdfSha256.slice(0, 12)}…
												</span>{:else}<span class="text-muted-foreground">
													{workspace.t('ui.ws.invoice.archiving')}
												</span>{/if}
										</dd>
									</div>{/if}
								{#if invoice.reminderLevel > 0}<div class="flex justify-between gap-2">
										<dt class="text-muted-foreground">{workspace.t('ui.ws.invoice.reminders')}</dt>
										<dd>{invoice.reminderLevel}</dd>
									</div>{/if}
								{#if model.nextReminder && !model.nextReminder.due}<div class="flex justify-between gap-2">
										<dt class="text-muted-foreground">{workspace.t('ui.ws.invoice.next_reminder')}</dt>
										<dd>
											{workspace.t('ui.ws.invoice.next_reminder_from', {
												level: model.nextReminder.level,
												date: workspace.i18n.date(model.nextReminder.since),
											})}
										</dd>
									</div>{/if}
							</dl>
							{#if invoice.payments.length > 0}
								<h3 class="mt-4 mb-1 text-sm font-medium">{workspace.t('ui.ws.invoice.payments')}</h3>
								<ul class="text-sm">
									{#each invoice.payments as payment, index (index)}<li class="flex justify-between">
											<span>{workspace.i18n.date(payment.date)}</span><span class="tabular-nums">
												{workspace.i18n.money(payment.amount)}
											</span>
										</li>{/each}
								</ul>
							{/if}
						</Card.Content>
					</Card.Root>
					{#if invoice.status !== 'draft'}<Card.Root>
							<Card.Header>
								<Card.Title>
									<h2 class="flex items-center gap-2 text-sm font-semibold">
										<Send aria-hidden="true" class="size-4" />{workspace.t('ui.ws.invoice.sends')}
									</h2>
								</Card.Title>
							</Card.Header>
							<Card.Content><InvoiceSendLog model={sending} /></Card.Content>
						</Card.Root>
						<InvoiceSendDialog model={sending} {invoice} />{/if}
					<Card.Root>
						<Card.Content>
							<Tabs.Root value="comments">
								<Tabs.List class="mobile-segments max-md:flex-wrap max-md:w-full mb-3">
									<Tabs.Trigger value="comments">{workspace.t('ui.ws.comments.title')}</Tabs.Trigger><Tabs.Trigger
										value="files"
									>
										{workspace.t('ui.ws.documents.attachments')}
									</Tabs.Trigger><Tabs.Trigger value="activity">{workspace.t('ui.ws.nav.activity')}</Tabs.Trigger>
								</Tabs.List>
								<Tabs.Content value="comments">
									{#key invoice.id}<CommentThread
											target={{ kind: 'invoice', id: invoice.id }}
											context={{ label: invoice.number, path: `/finance/invoices/${invoice.id}` }}
											{people}
										/>{/key}
								</Tabs.Content>
								<Tabs.Content value="files">
									<AttachmentPanel target={{ kind: 'invoice', id: invoice.id }} />
								</Tabs.Content>
								<Tabs.Content value="activity"><ObjectTimeline targetId={invoice.id} {people} /></Tabs.Content>
							</Tabs.Root>
						</Card.Content>
					</Card.Root>
				</div>
			</div>
		{/snippet}
	</AsyncView>
</ModuleGate>

<Dialog.Root bind:open={paymentOpen}>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="sm:max-w-sm">
		<Dialog.Header><Dialog.Title>{workspace.t('ui.ws.invoice.record_payment')}</Dialog.Title></Dialog.Header>
		<form id="payment-form" class="space-y-3" onsubmit={savePayment}>
			<FormField id="pay-amount" label={workspace.t('ui.ws.invoice.payment_amount')}>
				<Input id="pay-amount" inputmode="decimal" bind:value={paymentAmount} />
			</FormField>
			<FormField id="pay-date" label={workspace.t('ui.ws.invoice.payment_date')}>
				<Input id="pay-date" type="date" bind:value={paymentDate} />
			</FormField>
		</form>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (paymentOpen = false)}>{workspace.t('ui.ws.cancel')}</Button><Button
				type="submit"
				form="payment-form"
			>
				{workspace.t('ui.save')}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
<ConfirmDialog bind:request={confirm} />
