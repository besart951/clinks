<script lang="ts">
	import FileText from '@lucide/svelte/icons/file-text';
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import NotebookPen from '@lucide/svelte/icons/notebook-pen';

	import { actionBar } from '@clinks/ui/kit/action-bar';
	import { onMount, tick } from 'svelte';
	import Eye from '@lucide/svelte/icons/eye';
	import Send from '@lucide/svelte/icons/send';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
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
	import ContactPicker from '#lib/components/common/ContactPicker.svelte';
	import UnsavedChangesGuard from '#lib/components/common/UnsavedChangesGuard.svelte';
	import ModuleGate from '#lib/components/shell/ModuleGate.svelte';
	import { InvoiceEditorModel } from '#lib/features/finance/invoice-editor.svelte';
	import { paymentDetails } from '@clinks/domain/qr-bill';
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
	/** A numbered invoice can be paid once an IBAN or a QR-IBAN is on file. */
	const payable = $derived(!workspace.session.tenant || paymentDetails(workspace.session.tenant, '1') !== null);
	const heading = 'flex items-center gap-2 text-sm font-semibold';
	onMount(() => {
		const stops = [model.resource.connect(), model.physio.resource.connect()];
		return () => stops.forEach((stop) => stop());
	});

	let editingPeriod = $state(false);
	let periodStart = $state<HTMLInputElement | null>(null);

	async function editPeriod() {
		editingPeriod = true;
		await tick();
		periodStart?.focus();
	}

	let previewOpen = $state(false);

	/** Scales the A4 sheet down to the phone's width; the wrapper takes the scaled height, so nothing overlaps. */
	function fitWidth(frame: HTMLElement) {
		const sheet = frame.firstElementChild as HTMLElement | null;
		if (!sheet) return;
		const update = () => {
			const scale = Math.min(1, frame.clientWidth / sheet.offsetWidth);
			sheet.style.transform = `scale(${scale})`;
			frame.style.height = `${sheet.offsetHeight * scale}px`;
		};
		const observer = new ResizeObserver(update);
		observer.observe(frame.parentElement ?? frame);
		observer.observe(sheet);
		update();
		return () => observer.disconnect();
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
			<!-- A workspace from edge to edge: the bar stays, the sheet scrolls with the page, the inspector on its own. -->
			<div class="stuck-page -mx-4 -my-5 sm:-mx-6 sm:-my-6">
				<div class="stuck-bar z-10 md:sticky md:top-0">
					<header
						class="bg-background/90 flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-2 backdrop-blur sm:px-6"
					>
						<div class="min-w-0">
							<a
								class="text-muted-foreground hover:text-foreground inline-flex min-h-6 items-center gap-0.5 text-xs pointer-coarse:min-h-11"
								href={href('/finance')}
							>
								<ChevronLeft class="size-3.5" aria-hidden="true" />{workspace.t('ui.ws.command.group_invoices')}
							</a>
							<div class="flex flex-wrap items-center gap-2.5">
								<h1 class="text-lg leading-tight font-semibold">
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
						class="bg-background grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-4 border-b p-4 sm:p-5 xl:sticky xl:top-14 xl:col-start-2 xl:row-start-1 xl:max-h-[calc(100dvh-3.5rem)] xl:overflow-y-auto xl:border-b-0 xl:border-l"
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
										error={model.fields.serviceFrom}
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
									<FormField id="inv-to" label={workspace.t('ui.ws.invoice.service_to')} error={model.fields.serviceTo}>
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
					class="bg-background/95 sticky bottom-[calc(3.25rem+env(safe-area-inset-bottom))] z-10 flex items-center gap-2 border-t px-4 py-3 backdrop-blur md:hidden"
				>
					<!-- Above the phone's bottom navigation, which is 3.25rem plus the safe area. -->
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
					<Button class="ms-auto" disabled={model.busy || !model.partyId} onclick={() => save(true)}>
						<Send class="size-4" aria-hidden="true" />{workspace.t('ui.ws.invoice.issue')}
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
					<div class="bg-sunken min-h-0 flex-1 overflow-y-auto p-3">
						{#if workspace.session.tenant && previewOpen}
							<div class="overflow-hidden" {@attach fitWidth}>
								<div class="invoice-sheet w-[794px] origin-top-left rounded-sm">
									<InvoiceDocument
										invoice={model.preview(workspace.t('ui.ws.invoice.draft_number'))}
										recipient={contact?.billing ?? null}
										tenant={workspace.session.tenant}
									/>
								</div>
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
