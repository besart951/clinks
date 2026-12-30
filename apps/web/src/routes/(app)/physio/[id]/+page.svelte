<script lang="ts">
	import ClipboardList from '@lucide/svelte/icons/clipboard-list';
	import Folder from '@lucide/svelte/icons/folder';
	import FileText from '@lucide/svelte/icons/file-text';
	import Link from '@lucide/svelte/icons/link';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import { fieldMode } from '@clinks/domain/field-mode';
	import RecipientPlans from '#lib/components/media/RecipientPlans.svelte';
	import ContractList from '#lib/components/contracts/ContractList.svelte';

	import ContactLinks from '#lib/components/contacts/ContactLinks.svelte';
	import { ContactLinksModel } from '#lib/features/contacts/contact-links.svelte';
	import { canSetRole } from '#lib/features/contacts/contact-roles';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import Plus from '@lucide/svelte/icons/plus';
	import CalendarRange from '@lucide/svelte/icons/calendar-range';
	import ReceiptText from '@lucide/svelte/icons/receipt-text';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Phone from '@lucide/svelte/icons/phone';
	import UserRound from '@lucide/svelte/icons/user-round';
	import { Button } from '@clinks/ui/components/ui/button';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import SkeletonRows from '#lib/components/common/SkeletonRows.svelte';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import { invoiceTone } from '#lib/components/common/tones';
	import DetailHeader from '#lib/components/kit/DetailHeader.svelte';
	import DetailMenu from '#lib/components/kit/DetailMenu.svelte';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import PatientSummary from '#lib/components/physio/PatientSummary.svelte';

	import AccordionSection from '#lib/components/kit/AccordionSection.svelte';
	import AttributeList from '#lib/components/kit/AttributeList.svelte';
	import SideCard from '@clinks/ui/kit/SideCard.svelte';
	import PastToggle from '@clinks/ui/kit/PastToggle.svelte';
	import ProgressRing from '@clinks/ui/kit/ProgressRing.svelte';

	import AppointmentRow from '#lib/components/kit/AppointmentRow.svelte';
	import { personBadge } from '@clinks/ui/kit/avatar';
	import { insuranceFields, patientMasterFields } from '#lib/features/contacts/care-fields';
	import AttachmentPanel from '#lib/components/collaboration/AttachmentPanel.svelte';
	import PrescriptionDialog from '#lib/components/physio/PrescriptionDialog.svelte';
	import SeriesDialog from '#lib/components/physio/SeriesDialog.svelte';
	import PatientNotes from '#lib/components/physio/PatientNotes.svelte';
	import { AttachmentsModel } from '#lib/features/collaboration/attachments.svelte';
	import ModuleGate from '#lib/components/common/ModuleGate.svelte';
	import { PatientRecordModel } from '#lib/features/physio/patient-record.svelte';
	import {
		activePrescription,
		prescriptionAlertLabel,
		birthdayOf,
		prescriptionProgress,
	} from '#lib/features/physio/prescriptions';
	import { NoteForm } from '#lib/features/physio/note-form.svelte';
	import { PrescriptionForm } from '#lib/features/physio/prescription-form.svelte';
	import { SeriesForm } from '#lib/features/physio/series-form.svelte';
	import { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import { effectiveStatus, invoiceTotals } from '@clinks/domain/money';
	import { ageOn, today } from '@clinks/domain/dates';
	import type { Prescription } from '@clinks/domain/physio';
	import type { PartyId } from '@clinks/domain/ids';
	import { href, navigate, routeQuery } from '#lib/navigation';
	import { useQuickCreate } from '#lib/features/shell/quick-create.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const showOrder = routeQuery(page.url).get('section') === 'prescriptions';
	function focusOrder(node: HTMLElement) {
		const frame = requestAnimationFrame(() => {
			node.focus({ preventScroll: true });
			node.scrollIntoView({ block: 'center' });
		});
		return () => cancelAnimationFrame(frame);
	}
	const quick = useQuickCreate();
	const session = workspace.session;
	const id = page.params.id as PartyId;
	const model = new PatientRecordModel(workspace, id);
	const links = new ContactLinksModel(workspace, id, () => ['patient']);
	const attachments = new AttachmentsModel(workspace, { kind: 'party', id });
	let attachmentPanel = $state<AttachmentPanel>();
	const people = new PeopleDirectory(workspace);
	const prescriptionForm = new PrescriptionForm(workspace);
	const noteForm = new NoteForm(workspace);
	const seriesForm = new SeriesForm(workspace);
	// One mode for the file's values; the API checks the right again on every write.
	const mode = $derived(fieldMode(session, 'physio.write'));
	const canWrite = $derived(mode === 'edit');
	const text = { t: workspace.t.bind(workspace), date: (value: string) => workspace.i18n.date(value) };
	let prescriptionOpen = $state(false);
	let seriesOpen = $state(false);

	onMount(() => {
		// Who opens a file with health data is noted in the access log, like every change to it.
		if (session.hasModule('physio') && session.can('physio.read')) workspace.recordAccess.opened(id, 'patient');
		const stops = [model.resource.connect(), links.connect()];
		return () => stops.forEach((stop) => stop());
	});

	function editPrescription(prescription: Prescription | null) {
		prescriptionForm.start(id, prescription);
		prescriptionOpen = true;
	}

	function openSeries(remaining: number) {
		seriesForm.start(remaining, session.user?.id ?? null);
		seriesOpen = true;
	}
</script>

<svelte:head>
	<title>{model.resource.data ? model.resource.data.patient.name : workspace.t('ui.ws.module.physio')} · CLinks</title>
</svelte:head>

<ModuleGate module="physio" permission="physio.read">
	<AsyncView resource={model.resource} skeleton="detail">
		{#snippet children({ patient, appointments, prescriptions, notes, invoices })}
			{@const active = activePrescription(prescriptions, patient.id)}
			{@const birthday = birthdayOf(patient)}
			{@const phone = patient.contactable.phone}
			{@const progress = active ? prescriptionProgress(active, appointments) : null}
			{@const now = new Date().toISOString()}
			{@const upcoming = appointments.filter((row) => row.start >= now).reverse()}
			{@const past = appointments.filter((row) => row.start < now)}
			{@const unbilled = appointments.filter(
				(row) => row.status === 'done' && row.billedInvoiceId === null && row.kind === 'physio',
			).length}
			{@const canBill = session.hasModule('finance') && session.can('finance.write')}
			{@const canPlan = canWrite && session.can('calendar.write')}
			{@const billPath = href(`/finance/invoices/new?contact=${patient.id}`)}
			<!-- One primary action, the one the file asks for now; the rest waits in the ⋯ menu. -->
			{@const primary = !active && canWrite ? 'prescribe' : unbilled > 0 && canBill ? 'bill' : canPlan ? 'plan' : null}

			<DetailHeader
				header={{
					title: patient.name,
					back: { label: workspace.t('ui.ws.physio.patients'), path: '/physio' },
					avatar: personBadge(patient.name),
					meta: birthday ? [workspace.t('ui.ws.inline.age', { years: ageOn(birthday, today()) })] : [],
					badges: [links.insurer, patient.party.language?.toUpperCase() ?? ''].filter(Boolean),
				}}
			>
				{#snippet actions()}
					{#if phone}<Button variant="ghost" size="icon-sm" href="tel:{phone}" aria-label={phone}>
							<Phone class="size-4" />
						</Button>{/if}
					{#if primary === 'prescribe'}<Button size="sm" onclick={() => editPrescription(null)}>
							<Plus class="size-4" />{workspace.t('ui.ws.physio.new_prescription')}
						</Button>
					{:else if primary === 'bill'}<Button size="sm" href={billPath}>
							<ReceiptText class="size-4" />{workspace.t('ui.ws.physio.bill_count', { count: unbilled })}
						</Button>
					{:else if primary === 'plan'}<Button size="sm" onclick={() => openSeries(progress?.remaining ?? 9)}>
							<CalendarRange class="size-4" />{workspace.t('ui.ws.physio.plan_series')}
						</Button>{/if}
				{/snippet}
				{#snippet menu()}
					<DetailMenu label={workspace.t('ui.ws.actions_for', { name: patient.name })}>
						<DropdownMenu.Item onclick={() => navigate(`/contacts/${patient.id}`)}>
							<UserRound class="size-4" />{workspace.t('ui.ws.physio.contact_card')}
						</DropdownMenu.Item>
						{#if canPlan && primary !== 'plan'}
							<DropdownMenu.Item onclick={() => openSeries(progress?.remaining ?? 9)}>
								<CalendarRange class="size-4" />{workspace.t('ui.ws.physio.plan_series')}
							</DropdownMenu.Item>
						{/if}
						{#if canBill && primary !== 'bill'}
							<DropdownMenu.Item onclick={() => navigate(`/finance/invoices/new?contact=${patient.id}`)}>
								<ReceiptText class="size-4" />
								{unbilled > 0
									? workspace.t('ui.ws.physio.bill_count', { count: unbilled })
									: workspace.t('ui.ws.physio.bill_services')}
							</DropdownMenu.Item>
						{/if}
						{#if canWrite && primary !== 'prescribe'}
							<DropdownMenu.Item onclick={() => editPrescription(null)}>
								<Plus class="size-4" />{workspace.t('ui.ws.physio.new_prescription')}
							</DropdownMenu.Item>
						{/if}
					</DetailMenu>
				{/snippet}
			</DetailHeader>

			<PatientSummary
				{upcoming}
				prescription={{ active, progress, create: canWrite ? () => editPrescription(null) : undefined }}
				billing={{ invoices, unbilled, path: canBill ? billPath : undefined }}
			/>
			<div class="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
				<div class="grid min-w-0 gap-3">
					<AccordionSection
						section={{ id: 'patient.master', icon: UserRound, title: workspace.t('ui.ws.contacts.master_data') }}
					>
						<AttributeList
							list={{ fields: patientMasterFields(patient, 'patient', text), mode }}
							onsave={(field, value) => model.saveField(patient, field.key, value, field.label)}
						/>
					</AccordionSection>
					<!-- Relationships determine the insurer and the height above all following actions.
					     Keep the summary and master data available while this first read settles. -->
					{#if links.resource.status === 'loading'}
						<SkeletonRows variant="detail" />
					{:else}
						<AccordionSection
							section={{
								id: 'patient.insurance',
								icon: ShieldCheck,
								title: workspace.t('ui.ws.physio.insurance'),
								count: links.insurer,
								// Open while something for billing is missing: the insurer or the insurance number.
								defaultOpen: !links.insurer || !patient.aggregate.facets.patient?.insuranceNumber,
							}}
						>
							<AttributeList
								list={{ fields: insuranceFields(patient, 'patient', text), mode }}
								onsave={(field, value) => model.saveField(patient, field.key, value, field.label)}
							/>
						</AccordionSection>
						<AccordionSection
							section={{
								id: 'patient.links',
								icon: Link,
								title: workspace.t('ui.ws.link.title'),
								count: links.rows.length,
							}}
						>
							<ContactLinks
								model={links}
								readonly={!workspace.session.can('contacts.write') || !canSetRole(workspace, 'patient')}
							/>
						</AccordionSection>
						<AccordionSection
							section={{
								id: 'patient.prescriptions',
								openOnEntry: showOrder,
								icon: ClipboardList,
								title: workspace.t('ui.ws.physio.prescriptions'),
								count: prescriptions.length,
								empty: prescriptions.length === 0,
								add: canWrite
									? { label: workspace.t('ui.ws.physio.new_prescription'), onadd: () => editPrescription(null) }
									: undefined,
							}}
						>
							<div class="grid gap-1">
								{#each prescriptions as prescription, index (prescription.id)}
									{@const state = prescriptionProgress(prescription, appointments)}
									{@const planned = appointments.filter(
										(row) => row.start >= now && row.status !== 'cancelled' && row.kind === 'physio',
									).length}
									<div
										tabindex="-1"
										{@attach showOrder && prescription.id === active?.id ? focusOrder : undefined}
										class="rise reveal-scope hover:bg-accent focus-visible:ring-ring grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-1 py-2 focus-visible:ring-2"
										style:--i={index}
									>
										<ProgressRing value={state.used} max={prescription.sessionsPrescribed} />
										<div class="grid min-w-0 gap-0.5 text-sm">
											<div class="flex flex-wrap items-baseline gap-2">
												<b class="font-semibold">
													{workspace.t('ui.ws.physio.prescription_number', { number: prescriptions.length - index })}
												</b>
												<span class="text-muted-foreground text-[13px]">
													{workspace.i18n.date(prescription.issuedOn)}
												</span>
												{#if state.alert && state.alert !== 'none'}<StatusBadge
														tone={state.alert === 'expired' ? 'neutral' : 'warning'}
														label={prescriptionAlertLabel(workspace, state)}
													/>{/if}
											</div>
											<span class="truncate">{prescription.diagnosis}</span>
											<span class="text-muted-foreground truncate text-[13px]">
												{prescription.doctor} · {workspace.t('ui.ws.physio.tariff', { tariff: prescription.tariff })} · {workspace.t(
													'ui.ws.physio.sessions_planned',
													{
														used: state.used,
														total: prescription.sessionsPrescribed,
														planned: prescription.id === active?.id ? planned : 0,
													},
												)}
											</span>
										</div>
										{#if canWrite}<Button
												variant="ghost"
												size="icon-sm"
												class="reveal"
												aria-label={workspace.t('ui.ws.physio.edit_prescription')}
												onclick={() => editPrescription(prescription)}
											>
												<Pencil class="size-4" />
											</Button>{/if}
									</div>
								{:else}
									<p class="text-muted-foreground px-1 text-sm">{workspace.t('ui.ws.physio.alert_none')}</p>
								{/each}
							</div>
						</AccordionSection>
						{#if workspace.session.can('physio.media.assign')}
							{#key patient.id}<RecipientPlans scope="physio" recipient={patient.id} name={patient.name} />{/key}
						{/if}
						<AccordionSection
							section={{ id: 'patient.contracts', icon: FileText, title: workspace.t('ui.ws.contract.contracts') }}
						>
							{#key patient.id}<ContractList
									filters={{ scope: 'physio', partyId: patient.id }}
									recipient={{ id: patient.id, name: patient.name, email: patient.contactable.email }}
								/>{/key}
						</AccordionSection>
						<AccordionSection
							section={{
								id: 'patient.documents',
								icon: Folder,
								title: workspace.t('ui.ws.module.documents'),
								count: attachments.resource.data?.length || undefined,
								// Do not open the drop zone while loading. Closing it at the end of the page can move an active pointer target.
								empty: !attachments.resource.data?.length,
								add: workspace.session.can('documents.write')
									? { label: workspace.t('ui.ws.documents.add'), onadd: () => attachmentPanel?.pick() }
									: undefined,
							}}
						>
							<AttachmentPanel
								bind:this={attachmentPanel}
								target={{ kind: 'party', id: patient.id }}
								model={attachments}
							/>
						</AccordionSection>
						<PatientNotes {id} {notes} form={noteForm} {people} />
					{/if}
				</div>

				<aside class="grid gap-4">
					<SideCard
						card={{
							title: workspace.t('ui.ws.contacts.upcoming'),
							count: upcoming.length,
							addLabel: workspace.t('ui.ws.command.new_appointment'),
						}}
						onadd={session.can('calendar.write') ? () => quick.appointment({ partyId: patient.id }) : undefined}
					>
						<div class="grid">
							{#each upcoming as appointment, index (appointment.id)}<AppointmentRow {appointment} {index} />{:else}
								<p class="text-muted-foreground px-1 text-[13px]">{workspace.t('ui.ws.contacts.no_appointments')}</p>
							{/each}
						</div>
						{#if past.length > 0}
							<PastToggle label={workspace.t('ui.ws.inline.past', { count: past.length })}>
								{#each past as appointment, index (appointment.id)}<AppointmentRow {appointment} {index} />{/each}
							</PastToggle>
						{/if}
					</SideCard>
					{#if session.hasModule('finance') && session.can('finance.read')}
						<SideCard card={{ title: workspace.t('ui.ws.command.group_invoices'), count: invoices.length }}>
							<div class="grid">
								{#each invoices as invoice (invoice.id)}
									{@const status = effectiveStatus(invoice, today())}
									<a
										class="hover:bg-accent grid h-10 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 rounded-md px-1 text-[13px]"
										href={href(`/finance/invoices/${invoice.id}`)}
									>
										<span class="truncate">
											<b class="font-mono text-xs font-medium">{invoice.number}</b>
											<span class="text-muted-foreground">{workspace.i18n.date(invoice.issueDate)}</span>
										</span>
										<span class="tabular-nums">{workspace.i18n.money(invoiceTotals(invoice).gross)}</span>
										<StatusBadge tone={invoiceTone[status]} label={workspace.t(`ui.ws.invoice.status.${status}`)} />
									</a>
								{:else}
									<p class="text-muted-foreground px-1 text-[13px]">{workspace.t('ui.ws.contacts.no_invoices')}</p>
								{/each}
							</div>
						</SideCard>
					{/if}
				</aside>
			</div>
		{/snippet}
	</AsyncView>
</ModuleGate>

<PrescriptionDialog bind:open={prescriptionOpen} form={prescriptionForm} />

{#if model.resource.data}<SeriesDialog
		bind:open={seriesOpen}
		form={seriesForm}
		patient={{ id, name: model.resource.data.patient.name }}
		people={people.people}
	/>{/if}
