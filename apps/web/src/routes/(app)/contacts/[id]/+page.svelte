<script lang="ts">
	import { fieldMode } from '@clinks/domain/field-mode';
	import ContactContracts from '#lib/components/contracts/ContactContracts.svelte';

	import ContactLinks from '#lib/components/contacts/ContactLinks.svelte';
	import ContactEmployments from '#lib/components/contacts/ContactEmployments.svelte';
	import ContactPoints from '#lib/components/contacts/ContactPoints.svelte';
	import ContactAddresses from '#lib/components/contacts/ContactAddresses.svelte';
	import { ContactLinksModel } from '#lib/features/contacts/contact-links.svelte';
	import { contactRoleLabels } from '#lib/features/contacts/contact-roles';
	import AppointmentMailSwitch from '#lib/components/contacts/AppointmentMailSwitch.svelte';
	import { onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import CalendarPlus from '@lucide/svelte/icons/calendar-plus';
	import ReceiptText from '@lucide/svelte/icons/receipt-text';
	import Send from '@lucide/svelte/icons/send';
	import Archive from '@lucide/svelte/icons/archive';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import HeartPulse from '@lucide/svelte/icons/heart-pulse';
	import House from '@lucide/svelte/icons/house';
	import Phone from '@lucide/svelte/icons/phone';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import { Button } from '@clinks/ui/components/ui/button';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import ConfirmDialog, { type ConfirmRequest } from '#lib/components/common/ConfirmDialog.svelte';
	import CommentThread from '#lib/components/collaboration/CommentThread.svelte';
	import AttachmentPanel from '#lib/components/collaboration/AttachmentPanel.svelte';
	import ObjectTimeline from '#lib/components/collaboration/ObjectTimeline.svelte';
	import ModuleGate from '#lib/components/shell/ModuleGate.svelte';
	import DetailHeader from '#lib/components/kit/DetailHeader.svelte';
	import RecordSummary from '#lib/components/common/RecordSummary.svelte';
	import ContactRelated from '#lib/components/contacts/ContactRelated.svelte';
	import ContactSheet from '#lib/components/contacts/ContactSheet.svelte';
	import ContactInsurance from '#lib/components/contacts/ContactInsurance.svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import AccordionSection from '#lib/components/contacts/ContactCard.svelte';
	import AttributeList from '#lib/components/kit/AttributeList.svelte';
	import InlineText from '#lib/components/kit/InlineText.svelte';
	import ContactLabelFields from '#lib/components/contacts/ContactLabelFields.svelte';
	import LabelChip from '#lib/components/contacts/LabelChip.svelte';
	import { groupsFor, namedLabels } from '#lib/features/contacts/contact-labels';
	import SideCard from '#lib/components/contacts/ContactSideCard.svelte';
	import PastToggle from '@clinks/ui/kit/PastToggle.svelte';
	import { nextAppointmentSummary } from '#lib/features/calendar/appointment-summary';
	import AppointmentRow from '#lib/components/kit/AppointmentRow.svelte';
	import { personBadge } from '@clinks/ui/kit/avatar';
	import { contactFacetSections, saveContactFacet } from '#lib/features/contacts/party-facets';
	import { sessionRoleCheck } from '#lib/data/parties';
	import { ContactDetailModel } from '#lib/features/contacts/contact-detail.svelte';
	import { identityFields, languageField } from '#lib/features/contacts/contact-fields';
	import { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import { bestPhone } from '@clinks/domain/party-contactable';
	import type { PartyId } from '@clinks/domain/ids';
	import { href, navigate } from '#lib/navigation';
	import { useQuickCreate } from '#lib/features/shell/quick-create.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { rememberSection } from '#lib/components/kit/section-memory';
	import ListTodo from '@lucide/svelte/icons/list-todo';
	import {
		ContactSections,
		optionalContactSections,
		type OptionalContactSection,
	} from '#lib/features/contacts/contact-sections.svelte';

	const workspace = useWorkspace();
	const quick = useQuickCreate();
	const session = workspace.session;
	const desktop = new MediaQuery('(min-width: 64rem)');
	const id = page.params.id as PartyId;
	const model = new ContactDetailModel(workspace, id);
	const links = new ContactLinksModel(workspace, id, () => model.resource.data?.roles ?? []);
	const people = new PeopleDirectory(workspace);
	// One mode for the page's values; the API checks the right again on every write.
	const mode = $derived(fieldMode(session, 'contacts.write'));
	const canWrite = $derived(mode === 'edit');
	const text = { t: workspace.t.bind(workspace), date: (value: string) => workspace.i18n.date(value) };
	let confirm = $state<ConfirmRequest | null>(null);
	const uid = $props.id();
	const addSectionId = `${uid}-add-section`;
	const sections = new ContactSections({
		open: (sectionId) => rememberSection(workspace.platform.preferences, sectionId, true),
		hidden: () => void tick().then(() => document.getElementById(addSectionId)?.focus()),
	});
	const sectionLabels = {
		points: 'ui.ws.contacts.section_add.points',
		addresses: 'ui.ws.contacts.section_add.addresses',
		labels: 'ui.ws.contacts.section_add.labels',
		links: 'ui.ws.contacts.section_add.links',
		employments: 'ui.ws.contacts.section_add.employments',
		notes: 'ui.ws.contacts.section_add.notes',
	} as const satisfies Record<OptionalContactSection, string>;

	function revealSection(key: string) {
		const section = optionalContactSections.find((entry) => entry === key);
		if (section) sections.reveal(section);
	}

	onMount(() => {
		const stops = [model.resource.connect(), links.connect()];
		return () => stops.forEach((stop) => stop());
	});

	function askDelete() {
		const contact = model.resource.value.contact;
		confirm = {
			title: workspace.t('ui.ws.contacts.delete_one', { name: contact.name }),
			description: workspace.t('ui.ws.contacts.delete_text'),
			confirmLabel: workspace.t('ui.ws.delete'),
			destructive: true,
			onConfirm: async () => {
				if (await model.remove(contact)) await navigate('/contacts');
			},
		};
	}
</script>

<svelte:head>
	<title>{model.resource.data ? model.resource.data.contact.name : workspace.t('ui.ws.module.contacts')} · CLinks</title
	>
</svelte:head>

<ModuleGate permission="contacts.read">
	<AsyncView resource={model.resource} skeleton="detail">
		{#snippet children({ contact, appointments, invoices, mails, tasks, roles, catalog, linkedAccounts })}
			{@const now = new Date().toISOString()}
			{@const { party, contactable } = contact}
			{@const phone = bestPhone(contactable)}
			{@const upcoming = appointments.filter((entry) => entry.start >= now).reverse()}
			{@const canInvoice = session.can('finance.write') && session.hasModule('finance')}
			{@const past = appointments.filter((entry) => entry.start < now)}
			{@const labelsOffered = groupsFor(catalog, roles).length > 0}
			{@const counts = {
				points: contact.aggregate.contactPoints.length,
				addresses: contact.aggregate.addresses.length,
				labels: namedLabels(catalog, party.labels).length,
				links: links.rows.length,
				employments: contact.aggregate.employments.length,
				notes: party.notes.trim() ? 1 : 0,
			} satisfies Record<OptionalContactSection, number>}
			{@const addable = canWrite
				? optionalContactSections
						.filter((key) => !sections.shows(key, counts[key]) && (key !== 'labels' || labelsOffered))
						.map((key) => ({ key, label: workspace.t(sectionLabels[key]) }))
				: []}
			{#snippet appointmentsCard()}{#if session.can('calendar.read') && appointments.length > 0}
					<SideCard
						id="contact.appointments"
						card={{
							title: workspace.t('ui.ws.contacts.upcoming'),
							count: upcoming.length,
							addLabel: workspace.t('ui.ws.command.new_appointment'),
						}}
						onadd={session.can('calendar.write') ? () => quick.appointment({ partyId: contact.id }) : undefined}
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
				{/if}
			{/snippet}
			<ContactSheet>
				<DetailHeader
					header={{
						title: contact.name,
						back: { label: workspace.t('ui.ws.module.contacts'), path: '/contacts' },
						avatar: personBadge(contact.name),
						meta: [
							workspace.t(party.kind === 'organization' ? 'ui.ws.contacts.kind_company' : 'ui.ws.contacts.kind_person'),
						],
						badges: [
							...roles.map((role) => workspace.t(contactRoleLabels[role])),
							...(party.archived ? [workspace.t('ui.ws.contacts.is_archived')] : []),
						],
					}}
				>
					{#snippet actions()}
						{#if phone}<Button variant="ghost" size="icon-sm" href="tel:{phone}" aria-label={phone}>
								<Phone class="size-4" />
							</Button>{/if}
						{#if roles.includes('patient')}
							<Button variant="outline" size="sm" href={href(`/physio/${contact.id}`)}>
								<HeartPulse class="size-4" />{workspace.t('ui.ws.physio.open_record')}
							</Button>
						{/if}
						{#if roles.includes('client')}
							<Button variant="outline" size="sm" href={href(`/spitex/clients/${contact.id}`)}>
								<House class="size-4" />{workspace.t('ui.ws.spitex.open_client')}
							</Button>
						{/if}
						<!-- One primary action: an appointment, or an invoice for whoever may only bill. -->
						{#if session.can('calendar.write')}<Button
								size="sm"
								onclick={() => quick.appointment({ partyId: contact.id })}
							>
								<CalendarPlus class="size-4" />{workspace.t('ui.ws.command.new_appointment')}
							</Button>
						{:else if canInvoice}<Button
								size="sm"
								onclick={() => navigate(`/finance/invoices/new?contact=${contact.id}`)}
							>
								<ReceiptText class="size-4" />{workspace.t('ui.ws.command.new_invoice')}
							</Button>{/if}
						<DropdownMenu.Root>
							<DropdownMenu.Trigger>
								{#snippet child({ props })}<Button
										{...props}
										variant="ghost"
										size="icon-sm"
										aria-label={workspace.t('ui.ws.more_actions')}
									>
										<Ellipsis class="size-4" />
									</Button>{/snippet}
							</DropdownMenu.Trigger>
							<DropdownMenu.Content align="end">
								{#if canInvoice && session.can('calendar.write')}
									<DropdownMenu.Item onclick={() => navigate(`/finance/invoices/new?contact=${contact.id}`)}>
										<ReceiptText class="size-4" />{workspace.t('ui.ws.command.new_invoice')}
									</DropdownMenu.Item>
								{/if}
								{#if session.can('planner.write') && session.hasModule('planner')}
									<DropdownMenu.Item onclick={() => quick.task({ partyId: contact.id })}>
										<ListTodo class="size-4" />{workspace.t('ui.ws.command.new_task')}
									</DropdownMenu.Item>
								{/if}
								{#if session.can('mail.write') && session.hasModule('mail') && contactable.email}
									{@const to = contactable.email}
									<DropdownMenu.Item onclick={() => quick.mail({ to: [to] })}>
										<Send class="size-4" />{workspace.t('ui.ws.command.new_mail')}
									</DropdownMenu.Item>
								{/if}
								{#if canWrite}
									<DropdownMenu.Item onclick={() => model.setArchived(contact, !party.archived)}>
										<Archive class="size-4" />{party.archived
											? workspace.t('ui.ws.contacts.unarchive')
											: workspace.t('ui.ws.contacts.archive')}
									</DropdownMenu.Item>
									<DropdownMenu.Separator />
									<DropdownMenu.Item variant="destructive" onclick={askDelete}>
										<Trash2 class="size-4" />{workspace.t('ui.ws.delete')}
									</DropdownMenu.Item>
								{/if}
							</DropdownMenu.Content>
						</DropdownMenu.Root>
					{/snippet}
				</DetailHeader>
				{@const nextVisit = nextAppointmentSummary(workspace, upcoming)}
				{#if nextVisit}<RecordSummary label={workspace.t('ui.ws.record.summary')} items={[nextVisit]} />{/if}

				<div class="grid items-start gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(16rem,1fr)]">
					<div class="grid min-w-0 gap-3">
						{#each desktop.current ? ['master', 'points'] : ['points', 'appointments', 'master'] as block (block)}
							{#if block === 'master'}<AccordionSection
									section={{ id: 'contact.master', title: workspace.t('ui.ws.contacts.master_data') }}
								>
									<AttributeList
										list={{
											fields: [...identityFields(contact, text), languageField(contact, text)],
											mode,
										}}
										more={{ id: addSectionId, options: addable, onadd: revealSection }}
										onsave={(field, value) => model.saveField(contact, field.key, value, field.label)}
									/>
									{#if sections.shows('addresses', counts.addresses)}
										<ContactAddresses
											{contact}
											parties={links.parties}
											readonly={!canWrite}
											reveal={sections.revealOf('addresses')}
										/>
									{/if}
								</AccordionSection>
							{:else if block === 'points'}{#if sections.shows('points', counts.points)}<AccordionSection
										section={{
											id: 'contact.points',
											title: workspace.t('ui.ws.contact_point.title'),
											count: contact.aggregate.contactPoints.length,
										}}
									>
										<ContactPoints
											{contact}
											parties={links.parties}
											readonly={!canWrite}
											reveal={sections.revealOf('points')}
										/>
									</AccordionSection>{/if}
							{:else}{@render appointmentsCard()}{/if}
						{/each}
						<ContactInsurance {contact} />
						{#if labelsOffered && sections.shows('labels', counts.labels)}
							{@const labels = namedLabels(catalog, party.labels)}
							<AccordionSection
								section={{ id: 'contact.labels', title: workspace.t('ui.ws.labels.title'), count: labels.length }}
							>
								{#if canWrite}
									<ContactLabelFields
										rows
										{catalog}
										labels={party.labels}
										{roles}
										onchange={(next) => model.saveLabels(contact, next)}
										reveal={sections.revealOf('labels')}
									/>
								{:else}
									<div class="flex flex-wrap gap-1.5">
										{#each labels as label (label.id)}<LabelChip {label} />{/each}
									</div>
								{/if}
							</AccordionSection>
						{/if}
						{#each contactFacetSections( roles, contact.aggregate.facets, sessionRoleCheck(workspace), people.people.filter((member) => !linkedAccounts.has(member.id)), text.t ) as section (section.facet)}
							<AccordionSection section={{ id: 'contact.' + section.facet, title: section.title }}>
								<AttributeList
									list={section}
									onsave={(field, value) =>
										workspace.run(() => saveContactFacet(workspace.api, contact, section.facet, field.key, value))}
								/>
							</AccordionSection>
						{/each}
						{#if sections.shows('links', counts.links)}<AccordionSection
								section={{ id: 'contact.links', title: workspace.t('ui.ws.link.title'), count: links.rows.length }}
							>
								<ContactLinks model={links} readonly={!canWrite} reveal={sections.revealOf('links')} />
							</AccordionSection>{/if}
						{#if sections.shows('employments', counts.employments)}<AccordionSection
								section={{
									id: 'contact.employments',
									title: workspace.t('ui.ws.employment.title'),
									count: contact.aggregate.employments.length,
								}}
							>
								<ContactEmployments
									{contact}
									parties={links.parties}
									readonly={!canWrite}
									reveal={sections.revealOf('employments')}
								/>
							</AccordionSection>{/if}
						{#if sections.shows('notes', counts.notes)}<AccordionSection
								section={{ id: 'contact.notes', title: workspace.t('ui.ws.field.notes') }}
							>
								<InlineText
									text={{
										value: party.notes,
										placeholder: workspace.t('ui.ws.contacts.notes_placeholder'),
										label: workspace.t('ui.ws.field.notes'),
									}}
									readonly={!canWrite}
									reveal={sections.revealOf('notes')}
									onsave={(value) => model.saveField(contact, 'notes', value, workspace.t('ui.ws.field.notes'))}
								/>
							</AccordionSection>{/if}
						{#if session.can('documents.read')}
							<AccordionSection section={{ id: 'contact.documents', title: workspace.t('ui.ws.module.documents') }}>
								<AttachmentPanel target={{ kind: 'party', id: contact.id }} />
							</AccordionSection>
						{/if}
						<AccordionSection section={{ id: 'contact.comments', title: workspace.t('ui.ws.comments.title') }}>
							{#key contact.id}<CommentThread
									target={{ kind: 'party', id: contact.id }}
									context={{ label: contact.name, path: `/contacts/${contact.id}` }}
									{people}
								/>{/key}
						</AccordionSection>
						<AccordionSection section={{ id: 'contact.contracts', title: workspace.t('ui.ws.contract.contracts') }}>
							{#key party.id}<ContactContracts
									recipient={{ id: party.id, name: party.displayName, email: contactable.email }}
									{roles}
								/>{/key}
						</AccordionSection>
					</div>

					<aside class="grid min-w-0 gap-3">
						{#if desktop.current}{@render appointmentsCard()}{/if}{#if session.can('calendar.read')}<AppointmentMailSwitch
								{contact}
							/>{/if}
						{#if session.can('audit.read')}
							<AccordionSection
								section={{ id: 'contact.history', title: workspace.t('ui.ws.contacts.history'), defaultOpen: false }}
							>
								<ObjectTimeline targetId={contact.id} {people} />
							</AccordionSection>
						{/if}

						<ContactRelated {contact} {tasks} {mails} {invoices} />
					</aside>
				</div>
			</ContactSheet>
		{/snippet}
	</AsyncView>
</ModuleGate>

<ConfirmDialog bind:request={confirm} />
