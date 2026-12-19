<script lang="ts">
	import Notebook from '@lucide/svelte/icons/notebook';
	import Folder from '@lucide/svelte/icons/folder';
	import FileText from '@lucide/svelte/icons/file-text';
	import Link from '@lucide/svelte/icons/link';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import { fieldMode } from '@clinks/domain/field-mode';
	import { serviceLabel } from '#lib/features/calendar/appointment-heading';
	import ContractList from '#lib/components/contracts/ContractList.svelte';

	import { clientStatuses, isClientStatus } from '@clinks/domain/client-status';
	import Choice from '#lib/components/common/Choice.svelte';
	import ClientStatusBadge from '#lib/components/spitex/ClientStatusBadge.svelte';
	import { canSetRole } from '#lib/features/contacts/contact-roles';
	import ContactLinks from '#lib/components/contacts/ContactLinks.svelte';
	import { ContactLinksModel } from '#lib/features/contacts/contact-links.svelte';
	import VisitNeeds from '#lib/components/spitex/VisitNeeds.svelte';
	import CareOrderCard from '#lib/components/care/CareOrderCard.svelte';
	import CareRecordPanel from '#lib/components/care-record/CareRecordPanel.svelte';
	import ToggleChoice from '#lib/components/common/ToggleChoice.svelte';
	import { sectionEntry } from '#lib/features/spitex/client-section';
	import { navigate, routeQuery } from '#lib/navigation';
	import RowActions from '#lib/components/common/RowActions.svelte';
	import CalendarClock from '@lucide/svelte/icons/calendar-clock';
	import MapLink from '#lib/components/common/MapLink.svelte';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import KeyRound from '@lucide/svelte/icons/key-round';
	import UserRound from '@lucide/svelte/icons/user-round';
	import Phone from '@lucide/svelte/icons/phone';
	import Plus from '@lucide/svelte/icons/plus';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import AttachmentPanel from '#lib/components/collaboration/AttachmentPanel.svelte';
	import ModuleGate from '#lib/components/shell/ModuleGate.svelte';
	import DetailHeader from '#lib/components/kit/DetailHeader.svelte';

	import AccordionSection from '#lib/components/kit/AccordionSection.svelte';
	import AttributeList from '#lib/components/kit/AttributeList.svelte';
	import InlineText from '#lib/components/kit/InlineText.svelte';
	import SideCard from '@clinks/ui/kit/SideCard.svelte';
	import PastToggle from '@clinks/ui/kit/PastToggle.svelte';
	import SoapNote, { soapFields } from '#lib/components/kit/SoapNote.svelte';
	import { personBadge } from '@clinks/ui/kit/avatar';
	import { ClientFileModel } from '#lib/features/spitex/clients.svelte';
	import { insuranceFields, patientMasterFields } from '#lib/features/physio/patient-fields';
	import { formatAddress } from '@clinks/domain/address';
	import { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import { ageOn, today } from '@clinks/domain/dates';
	import type { Appointment } from '@clinks/domain/appointments';
	import type { PartyId } from '@clinks/domain/ids';
	import { bestPhone } from '@clinks/domain/party-contactable';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const model = new ClientFileModel(workspace, page.params.id as PartyId);
	const links = new ContactLinksModel(workspace, page.params.id as PartyId, () => ['client']);
	const people = new PeopleDirectory(workspace);
	// One mode for the file's values; the API checks the right again on every write.
	const mode = $derived(fieldMode(workspace.session, 'spitex.write'));
	const canWrite = $derived(mode === 'edit');
	const text = { t: workspace.t.bind(workspace), date: (value: string) => workspace.i18n.date(value) };
	const labels = {
		subjective: workspace.t('ui.ws.spitex.wellbeing'),
		objective: workspace.t('ui.ws.spitex.vitals'),
		assessment: workspace.t('ui.ws.spitex.evaluation'),
		plan: workspace.t('ui.ws.spitex.measures'),
	};
	const letters = { subjective: 'B', objective: 'V', assessment: 'E', plan: 'M' };
	let composing = $state(false);
	// «Pflege» opens from a link with ?tab=care.
	let tab = $state(routeQuery(page.url).get('tab') === 'care' ? 'care' : 'file');

	onMount(() => {
		// Who opens a file with health data is noted in the access log, like every change to it.
		const { session } = workspace;
		if (session.hasModule('spitex') && session.can('spitex.read'))
			workspace.recordAccess.opened(page.params.id as PartyId, 'client');
		const stops = [model.resource.connect(), links.connect()];
		return () => stops.forEach((stop) => stop());
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (await model.addNote()) composing = false;
	}
</script>

<svelte:head>
	<title>{model.resource.data ? model.resource.data.client.name : workspace.t('ui.ws.spitex.clients')} · CLinks</title>
</svelte:head>

{#snippet visitRow(visit: Appointment)}
	{@const assignee = people.get(visit.assigneeId)}
	<a
		class="hover:bg-accent grid h-10 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md px-1 text-[13px]"
		href={href(`/spitex?date=${visit.start.slice(0, 10)}`)}
	>
		<span class="flex min-w-0 items-baseline gap-1.5 whitespace-nowrap">
			<b class="font-medium">
				{workspace.i18n.format(new Date(visit.start), { weekday: 'short', day: 'numeric', month: 'short' })}
			</b>
			<span class="text-muted-foreground truncate">
				{[workspace.i18n.time(visit.start), serviceLabel(workspace, visit), visit.title]
					.filter((part, index, all) => part && all.indexOf(part) === index)
					.join(' · ')}
			</span>
		</span>
		{#if assignee}<span class="text-muted-foreground max-w-28 truncate text-xs">{assignee.name}</span>{:else}<span
				class="rounded-full border border-dashed border-[var(--warning)] px-2 text-[11px] text-[var(--warning)]"
			>
				{workspace.t('ui.ws.calendar.open')}
			</span>{/if}
	</a>
{/snippet}

<ModuleGate module="spitex" permission="spitex.read">
	<AsyncView resource={model.resource} skeleton="detail">
		{#snippet children({ client, visits, notes, needs })}
			{@const now = new Date().toISOString()}
			{@const upcoming = visits.filter((visit) => visit.start >= now).reverse()}
			{@const past = visits.filter((visit) => visit.start < now)}
			{@const { identity } = client.aggregate}
			{@const birthday = identity.kind === 'person' ? identity.person.birthday : null}
			{@const place = client.care.address ? formatAddress(client.care.address) : ''}
			{@const phone = bestPhone(client.care)}
			{@const next = upcoming[0]}
			{@const unassigned = upcoming.filter((visit) => visit.assigneeId === null).length}
			{@const running = needs.filter((need) => need.endsOn >= today()).length}
			<DetailHeader
				header={{
					title: client.name,
					back: { label: workspace.t('ui.ws.spitex.clients'), path: '/spitex/clients' },
					avatar: personBadge(client.name),
					meta: [birthday ? workspace.t('ui.ws.inline.age', { years: ageOn(birthday, today()) }) : '', place].filter(
						Boolean,
					),
					badges: [links.insurer].filter(Boolean),
				}}
			>
				{#snippet actions()}
					{#if canSetRole(workspace, 'client')}
						<Choice
							value={model.resource.value.status}
							class="h-8 w-36"
							label={workspace.t('ui.ws.client_status.title')}
							options={clientStatuses.map((status) => ({
								value: status,
								label: workspace.t(`ui.ws.client_status.${status}`),
							}))}
							onchange={(value) => isClientStatus(value) && model.setStatus(value)}
						/>
					{:else}
						<ClientStatusBadge status={model.resource.value.status} />
					{/if}
					{#if phone}<Button variant="ghost" size="icon-sm" href="tel:{phone}" aria-label={phone}>
							<Phone class="size-4" />
						</Button>{/if}
					{#if place}<MapLink {place} class="size-8" />{/if}
					<RowActions
						label={workspace.t('ui.ws.actions_for', { name: client.name })}
						actions={[
							{
								label: workspace.t('ui.ws.physio.contact_card'),
								icon: UserRound,
								onselect: () => navigate(`/contacts/${client.id}`),
							},
						]}
					/>
				{/snippet}
			</DetailHeader>
			<section
				aria-label={workspace.t('ui.ws.record.summary')}
				class="bg-card mb-2 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-xl border px-3 py-2 text-sm"
			>
				<div class="flex min-w-0 flex-wrap items-center gap-x-2">
					<CalendarClock class="text-muted-foreground size-4" />
					<span class="text-muted-foreground text-xs">{workspace.t('ui.ws.record.next_visit')}</span>
					<span class="font-medium tabular-nums">
						{next ? workspace.i18n.dateTime(next.start) : workspace.t('ui.ws.record.none_planned')}
					</span>
					{#if next}<span class="text-muted-foreground text-xs [overflow-wrap:anywhere]">
							{next.assigneeId ? (people.get(next.assigneeId)?.name ?? '') : workspace.t('ui.ws.calendar.open')}
						</span>{/if}
				</div>
				<div class="flex flex-wrap gap-x-4 text-xs">
					{#if unassigned > 0}<span class="text-[var(--warning)]">
							{workspace.t('ui.ws.record.unassigned')} · {unassigned}
						</span>{/if}
					<span class="text-muted-foreground">
						{workspace.t('ui.ws.record.open_needs')} · {running}
					</span>
				</div>
			</section>
			<div
				class="mb-3 flex items-start gap-2 rounded-lg border px-3 py-1.5 {client.party.notes
					? 'border-[var(--warning)]/40 bg-[var(--warning)]/10'
					: 'border-dashed'}"
			>
				<KeyRound
					class="mt-2 size-4 shrink-0 {client.party.notes ? 'text-[var(--warning)]' : 'text-muted-foreground'}"
				/>
				<div class="min-w-0 flex-1">
					<InlineText
						text={{
							value: client.party.notes,
							placeholder: workspace.t('ui.ws.spitex.access_placeholder'),
							label: workspace.t('ui.ws.spitex.access_note'),
						}}
						readonly={!canWrite}
						onsave={(value) =>
							model.saveField(client, { key: 'notes', value, label: workspace.t('ui.ws.spitex.access_note') })}
					/>
				</div>
			</div>

			<ToggleChoice
				choice={{
					id: 'client-tab',
					label: workspace.t('ui.ws.record.tabs'),
					look: 'segmented',
					quiet: true,
					options: [
						{ value: 'file', label: workspace.t('ui.ws.record.tab_file') },
						{ value: 'care', label: workspace.t('ui.ws.record.tab_care') },
					],
				}}
				value={tab}
				onchange={(value) => (tab = value)}
			/>

			{#if tab === 'care'}
				{#key client.id}<CareRecordPanel client={{ id: client.id, name: client.name }} />{/key}
			{:else}
				<div
					{@attach sectionEntry(routeQuery(page.url).get('section'))}
					class="mt-3 grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-[minmax(0,1fr)_320px]"
				>
					<div class="grid min-w-0 gap-3">
						{#key client.id}<CareOrderCard partyId={client.id} />{/key}
						<AccordionSection
							section={{ id: 'client.master', icon: UserRound, title: workspace.t('ui.ws.contacts.master_data') }}
						>
							<AttributeList
								list={{ fields: patientMasterFields(client, 'client', text), mode }}
								onsave={(field, value) => model.saveField(client, { key: field.key, value, label: field.label })}
							/>
						</AccordionSection>
						<AccordionSection
							section={{
								id: 'client.insurance',
								icon: ShieldCheck,
								title: workspace.t('ui.ws.physio.insurance'),
								count: links.insurer,
								defaultOpen: false,
							}}
						>
							<AttributeList
								list={{ fields: insuranceFields(client, 'client', text), mode }}
								onsave={(field, value) => model.saveField(client, { key: field.key, value, label: field.label })}
							/>
						</AccordionSection>
						<VisitNeeds partyId={client.id} {needs} status={model.resource.value.status} /><AccordionSection
							section={{
								id: 'client.notes',
								icon: Notebook,
								title: workspace.t('ui.ws.spitex.care_notes'),
								count: notes.length,
							}}
						>
							{#snippet tools()}
								{#if canWrite && !composing}<Button variant="ghost" size="sm" onclick={() => (composing = true)}>
										<Plus class="size-4" />{workspace.t('ui.ws.spitex.new_note')}
									</Button>{/if}
							{/snippet}
							{#if composing}
								<form class="bg-sunken mb-2 grid gap-2 rounded-lg border p-3" onsubmit={submit}>
									{#each soapFields as field (field)}
										<label class="grid gap-1">
											<span class="text-muted-foreground text-xs font-medium">{labels[field]}</span>
											<Textarea
												rows={2}
												class="bg-field min-h-0"
												bind:value={model.draft[field]}
												{@attach (node) => {
													if (field === 'subjective') node.focus();
												}}
											/>
										</label>
									{/each}
									<div class="flex justify-end gap-2">
										<Button variant="ghost" size="sm" type="button" onclick={() => (composing = false)}>
											{workspace.t('ui.ws.cancel')}
										</Button>
										<Button size="sm" type="submit" disabled={model.busy}>{workspace.t('ui.save')}</Button>
									</div>
								</form>
							{/if}
							<div class="grid">
								{#each notes as note, index (note.id)}
									<SoapNote
										{note}
										meta={{ author: people.get(note.authorId)?.name ?? '', labels, open: index === 0, letters }}
									/>
								{:else}
									{#if !composing}<p class="text-muted-foreground px-1 text-sm">
											{workspace.t('ui.ws.spitex.no_notes')}
										</p>{/if}
								{/each}
							</div>
						</AccordionSection>
						<AccordionSection
							section={{
								id: 'client.links',
								icon: Link,
								title: workspace.t('ui.ws.link.title'),
								count: links.rows.length,
							}}
						>
							<ContactLinks
								model={links}
								readonly={!workspace.session.can('contacts.write') || !canSetRole(workspace, 'client')}
							/>
						</AccordionSection>
						<AccordionSection
							section={{ id: 'client.documents', icon: Folder, title: workspace.t('ui.ws.module.documents') }}
						>
							<AttachmentPanel target={{ kind: 'party', id: client.id }} />
						</AccordionSection>
						<AccordionSection
							section={{ id: 'client.contracts', icon: FileText, title: workspace.t('ui.ws.contract.contracts') }}
						>
							{#key client.id}<ContractList
									filters={{ scope: 'spitex', partyId: client.id }}
									recipient={{ id: client.id, name: client.name, email: client.care.email }}
								/>{/key}
						</AccordionSection>
					</div>

					<aside class="grid gap-4">
						<SideCard card={{ title: workspace.t('ui.ws.spitex.visits'), count: upcoming.length }}>
							<div class="grid">
								{#each upcoming.slice(0, 8) as visit (visit.id)}{@render visitRow(visit)}{:else}
									<p class="text-muted-foreground px-1 text-[13px]">{workspace.t('ui.ws.contacts.no_appointments')}</p>
								{/each}
							</div>
							{#if past.length > 0}
								<PastToggle label={workspace.t('ui.ws.inline.past', { count: past.length })}>
									{#each past.slice(0, 20) as visit (visit.id)}{@render visitRow(visit)}{/each}
								</PastToggle>
							{/if}
						</SideCard>
					</aside>
				</div>
			{/if}
		{/snippet}
	</AsyncView>
</ModuleGate>
