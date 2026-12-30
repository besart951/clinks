<script lang="ts">
	import FileText from '@lucide/svelte/icons/file-text';
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import NotebookPen from '@lucide/svelte/icons/notebook-pen';

	import { actionBar } from '@clinks/ui/kit/action-bar';
	import { onMount, tick } from 'svelte';
	import Eye from '@lucide/svelte/icons/eye';
	import Send from '@lucide/svelte/icons/send';
	import RecordBack from '#lib/components/kit/RecordBack.svelte';
	import CalendarCheck from '@lucide/svelte/icons/calendar-check';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import InvoiceDocument from './InvoiceDocument.svelte';
	import InvoiceAccountHint from './InvoiceAccountHint.svelte';
	import InvoiceLines from './InvoiceLines.svelte';
	import PhysioCaseFields from '#lib/components/physio-billing/PhysioCaseFields.svelte';
	import PhysioCheckCard from '#lib/components/physio-billing/PhysioCheckCard.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import UnitInput from '#lib/components/common/UnitInput.svelte';
	import * as Sheet from '@clinks/ui/components/ui/sheet';
	import ConfirmDialog from '#lib/components/common/ConfirmDialog.svelte';
	import { type ConfirmRequest } from '#lib/state/confirmation';
	import ContactPicker from '#lib/components/common/ContactPicker.svelte';
	import UnsavedChangesGuard from '#lib/components/common/UnsavedChangesGuard.svelte';
	import ModuleGate from '#lib/components/common/ModuleGate.svelte';
	import { InvoiceEditorModel } from '#lib/features/finance/invoice-editor.svelte';
	import { paymentDetails } from '@clinks/domain/qr-bill';
	import type { AppointmentId, InvoiceId, PartyId } from '@clinks/domain/ids';
	import { href, navigate } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		id = null,
		partyId = null,
		appointmentId = null,
		visits = [],
	}: {
		id?: InvoiceId | null;
		partyId?: PartyId | null;
		appointmentId?: AppointmentId | null;
		visits?: AppointmentId[];
	} = $props();
	const workspace = useWorkspace();
	// svelte-ignore state_referenced_locally
	const model = new InvoiceEditorModel(workspace, id, { partyId, appointmentId, visits });
	/** A numbered invoice can be paid once an IBAN or a QR-IBAN is on file. */
	const payable = $derived(!workspace.session.tenant || paymentDetails(workspace.session.tenant, '1') !== null);
	const heading = 'flex items-center gap-2 text-sm font-semibold';
	onMount(() => model.resource.connect());

	let editingPeriod = $state(false);
	let periodStart = $state<HTMLInputElement | null>(null);

	async function editPeriod() {
		editingPeriod = true;
		await tick();
		periodStart?.focus();
	}

	let confirmation = $state<ConfirmRequest | null>(null);

	function pickRecipient(next: PartyId | null) {
		if (!next || next === model.partyId || model.busy) return;
		if (!model.boundRecipient) {
			model.selectRecipient(next);
			return;
		}
		if (model.existing) {
			// The existing draft keeps its case. UnsavedChangesGuard handles any edits before leaving.
			void navigate('/finance/invoices/new?contact=' + next);
			return;
		}
		const recipient = model.resource.data?.contacts.find((row) => row.id === next);
		if (!recipient) return;
		confirmation = {
			title: workspace.t('ui.ws.invoice.switch_recipient'),
			description: workspace.t('ui.ws.invoice.switch_details', { name: recipient.name }),
			confirmLabel: workspace.t('ui.ws.invoice.start_again'),
			destructive: true,
			onConfirm: () => {
				editingPeriod = false;
				model.selectRecipient(next);
			},
		};
	}

	let previewOpen = $state(false);

	async function save(issue: boolean) {
		const saved = await model.save(issue);
		if (saved) await navigate(`/finance/invoices/${saved.id}`);
	}
</script>

<UnsavedChangesGuard dirty={model.dirty && !model.busy} />

<ConfirmDialog bind:request={confirmation} />
<ModuleGate module="finance" permission="finance.write">
	<AsyncView resource={model.resource} skeleton="detail">
		{#snippet children(data)}
			{@const contact = data.contacts.find((row) => row.id === model.partyId) ?? null}
			<!-- A workspace from edge to edge: the bar stays, the sheet scrolls with the page, the inspector on its own. -->
			<div class="stuck-page md:-mx-6 md:-my-6">
				<div class="stuck-bar z-10 md:sticky md:top-0">
					<header
						class="md:bg-background/90 flex min-h-14 max-md:mb-3 max-md:border-0 max-md:p-0 flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-2 backdrop-blur sm:px-6"
					>
						<div class="min-w-0">
							<RecordBack back={{ path: '/finance', label: workspace.t('ui.ws.command.group_invoices') }} />
							<div class="flex flex-wrap items-center gap-2.5">
								<h1 class="text-lg leading-tight font-semibold max-md:text-xl">
									{data.invoice?.number ?? workspace.t('ui.ws.invoice.new_draft')}
								</h1>
								<span
									class="inline-flex h-5 items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 text-[11px] font-medium"
								>
									<span class="size-1.5 rounded-full bg-amber-500" aria-hidden="true"></span>{workspace.t(
										'ui.ws.invoice.status.draft',
									)}
								</span>
							</div>
						</div>
						<!-- On a phone these move to the bar at the bottom, in reach of the thumb. -->
						<div class="ml-auto hidden flex-wrap gap-2 md:flex">
							<Button variant="outline" size="sm" onclick={() => workspace.platform.files.print()}>
								<Eye class="size-4" aria-hidden="true" />{workspace.t('ui.ws.invoice.pdf_preview')}
							</Button>
							<Button variant="outline" size="sm" disabled={model.busy} onclick={() => save(false)}>
								{workspace.t('ui.ws.invoice.save_draft')}
							</Button>
							<Button size="sm" disabled={model.busy || !model.partyId} onclick={() => save(true)}>
								<Send class="size-4" aria-hidden="true" />{workspace.t('ui.ws.invoice.issue')}
							</Button>
						</div>
					</header>
				</div>

				<div class="grid xl:grid-cols-[minmax(0,1fr)_24rem]">
					<!-- First in the document, so a phone starts with the form; from xl it is the right-hand column. -->
					<aside
						class="md:bg-background max-md:border-0 max-md:p-0 max-md:mb-4 grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-4 border-b p-4 sm:p-5 xl:sticky xl:top-14 xl:col-start-2 xl:row-start-1 xl:max-h-[calc(100dvh-3.5rem)] xl:overflow-y-auto xl:border-b-0 xl:border-l"
						aria-label={workspace.t('ui.ws.invoice.inspector')}
					>
						{#if !payable}<InvoiceAccountHint />{/if}

						<section
							class="bg-card grid gap-3 rounded-[var(--detail-radius)] border p-3"
							aria-labelledby="inv-edit-title"
						>
							<h2 id="inv-edit-title" class={heading}>
								<FileText class="size-4" aria-hidden="true" />{workspace.t('ui.ws.invoice.edit_panel')}
							</h2>
							<FormField
								id="inv-contact"
								label={workspace.t('ui.ws.finance.recipient')}
								feedback={{
									error: model.fields.partyId,
									hint: id && model.boundRecipient ? workspace.t('ui.ws.invoice.new_recipient_hint') : undefined,
								}}
							>
								<ContactPicker
									field={{ id: 'inv-contact', allowEmpty: false, invalid: !!model.fields.partyId }}
									bind:value={() => model.partyId, pickRecipient}
									contacts={data.contacts}
								/>
							</FormField>
							<div class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3">
								<FormField id="inv-date" label={workspace.t('ui.ws.finance.issue_date')}>
									<Input id="inv-date" type="date" class="bg-field" bind:value={model.issueDate} />
								</FormField>
								<FormField id="inv-days" label={workspace.t('ui.ws.finance.payment_term')}>
									<UnitInput
										id="inv-days"
										class="bg-field"
										maxlength={3}
										unit={workspace.t('ui.ws.unit.days')}
										bind:value={() => model.paymentDays, (next) => (model.paymentDays = next ?? 0)}
									/>
								</FormField>
							</div>
							{#if editingPeriod || model.hasExplicitServicePeriod || model.fields.serviceFrom || model.fields.serviceTo}
								<div class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3">
									<FormField
										feedback={{ error: model.fields.serviceFrom }}
										id="inv-from"
										label={workspace.t('ui.ws.invoice.service_from')}
									>
										<Input
											id="inv-from"
											bind:ref={periodStart}
											aria-invalid={!!model.fields.serviceFrom}
											type="date"
											class="bg-field"
											value={model.serviceFrom}
											onchange={(event) => model.setService('from', event.currentTarget.value)}
										/>
									</FormField>
									<FormField
										id="inv-to"
										label={workspace.t('ui.ws.invoice.service_to')}
										feedback={{ error: model.fields.serviceTo }}
									>
										<Input
											id="inv-to"
											type="date"
											class="bg-field"
											value={model.serviceTo}
											aria-invalid={!!model.fields.serviceTo}
											onchange={(event) => model.setService('to', event.currentTarget.value)}
										/>
									</FormField>
								</div>
							{:else}
								<Button type="button" variant="ghost" size="sm" class="-ml-2 justify-self-start" onclick={editPeriod}>
									<CalendarCheck class="size-4" aria-hidden="true" />{workspace.t('ui.ws.invoice.edit_service_period')}
								</Button>
							{/if}
						</section>

						{#if model.physioCase}
							<PhysioCheckCard
								check={{
									issues: model.physioIssues(workspace.t('ui.ws.invoice.draft_number')),
									patientPath: model.partyId ? href(`/physio/${model.partyId}`) : null,
								}}
							/>
							<PhysioCaseFields
								bind:physioCase={model.physioCase}
								prescriptions={model.physio.prescriptionsOf(model.partyId)}
							/>
						{/if}

						<InvoiceLines {model} />

						{#if model.partyId && model.unbilled.length > 0}
							<section
								class="bg-card grid gap-2 rounded-[var(--detail-radius)] border p-3"
								aria-labelledby="inv-unbilled-title"
							>
								<h2 id="inv-unbilled-title" class={heading}>
									<CalendarDays class="size-4" aria-hidden="true" />{workspace.t('ui.ws.finance.unbilled')}
								</h2>
								<p class="text-muted-foreground text-xs leading-relaxed">
									{workspace.t('ui.ws.finance.unbilled_text')}
								</p>
								<ul class="grid gap-1 text-sm">
									{#each model.unbilled as appointment (appointment.id)}
										<li class="flex items-center gap-2">
											<CalendarCheck class="text-muted-foreground size-4" aria-hidden="true" />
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
							</section>
						{/if}

						<!-- The heading is the field's visible label. -->
						<section
							class="bg-card grid gap-2 rounded-[var(--detail-radius)] border p-3"
							aria-labelledby="inv-notes-label"
						>
							<h2 id="inv-notes-label" class={heading}>
								<NotebookPen class="size-4" aria-hidden="true" />{workspace.t('ui.ws.finance.notes')}
							</h2>
							<Textarea
								id="inv-notes"
								rows={3}
								class="bg-field"
								aria-labelledby="inv-notes-label"
								bind:value={model.notes}
							/>
						</section>
					</aside>

					<!-- The sheet beside or below the form from a tablet on; a phone opens it full screen. -->
					<section
						class="bg-sunken hidden min-w-0 p-4 sm:p-6 md:block xl:col-start-1 xl:row-start-1 xl:p-10"
						aria-label={workspace.t('ui.ws.invoice.preview')}
					>
						{#if workspace.session.tenant}
							<div class="invoice-sheet mx-auto max-w-[794px] overflow-hidden rounded-sm">
								<InvoiceDocument
									invoice={model.preview(workspace.t('ui.ws.invoice.draft_number'))}
									recipient={contact?.billing ?? null}
									tenant={workspace.session.tenant}
									editing
								/>
							</div>
						{/if}
					</section>
				</div>
				<div
					{@attach actionBar}
					data-invoice-actions
					class="bg-card @container/actions sticky max-md:-mx-(--mobile-gutter) max-md:px-(--mobile-gutter) max-[22rem]:gap-1 max-[22rem]:[&_button]:px-2 bottom-(--mobile-nav-height) z-10 flex items-center gap-2 border-t px-4 py-3 md:hidden"
				>
					<!-- Icon only: three labelled buttons do not fit a 320 px phone. -->
					<Button
						variant="outline"
						size="icon"
						class="touch-target shrink-0"
						aria-label={workspace.t('ui.ws.invoice.preview')}
						onclick={() => (previewOpen = true)}
					>
						<Eye class="size-4" aria-hidden="true" />
					</Button>
					<Button variant="ghost" disabled={model.busy} onclick={() => save(false)}>
						{workspace.t('ui.ws.invoice.save_draft_short')}
					</Button>
					<Button
						class="ms-auto h-auto min-w-0 shrink py-1.5 leading-tight whitespace-normal wrap-anywhere"
						disabled={model.busy || !model.partyId}
						onclick={() => save(true)}
					>
						<Send class="size-4 @max-[16rem]/actions:hidden" aria-hidden="true" />{workspace.t('ui.ws.invoice.issue')}
					</Button>
				</div>
			</div>
			<Sheet.Root bind:open={previewOpen}>
				<Sheet.Content
					side="bottom"
					closeLabel={workspace.t('ui.ws.close')}
					class="gap-0 rounded-none p-0 data-[side=bottom]:h-dvh data-[side=bottom]:max-h-dvh"
				>
					<Sheet.Header class="border-b">
						<Sheet.Title>{workspace.t('ui.ws.invoice.preview')}</Sheet.Title>
					</Sheet.Header>
					<!-- svelte-ignore a11y_no_noninteractive_tabindex (the paper must scroll by keyboard in landscape) -->
					<div
						role="region"
						aria-label={workspace.t('ui.ws.invoice.preview')}
						tabindex="0"
						class="bg-sunken min-h-0 flex-1 overflow-y-auto p-3 focus-visible:-outline-offset-2"
					>
						{#if workspace.session.tenant && previewOpen}
							<div class="invoice-sheet mx-auto max-w-[794px] overflow-hidden rounded-sm">
								<InvoiceDocument
									invoice={model.preview(workspace.t('ui.ws.invoice.draft_number'))}
									recipient={contact?.billing ?? null}
									tenant={workspace.session.tenant}
								/>
							</div>
						{/if}
					</div>
				</Sheet.Content>
			</Sheet.Root>
		{/snippet}
	</AsyncView>
</ModuleGate>

<style>
	/* The sheet lies on the desk; print shows the document alone. */
	.invoice-sheet {
		box-shadow:
			0 1px 2px rgb(0 0 0 / 0.08),
			0 24px 60px -12px rgb(0 0 0 / 0.35);
	}
	@media print {
		.invoice-sheet {
			box-shadow: none;
		}
	}
</style>
