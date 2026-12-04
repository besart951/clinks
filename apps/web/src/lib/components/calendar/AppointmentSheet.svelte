<script lang="ts">
	import ReserveDialog from '../spitex/ReserveDialog.svelte';
	import AppointmentTimePlaceFields from './AppointmentTimePlaceFields.svelte';
	import AppointmentRow from './AppointmentRow.svelte';
	import Tag from '@lucide/svelte/icons/tag';
	import ClipboardList from '@lucide/svelte/icons/clipboard-list';
	import StickyNote from '@lucide/svelte/icons/sticky-note';
	import Users from '@lucide/svelte/icons/users';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import ReceiptText from '@lucide/svelte/icons/receipt-text';
	import UserRound from '@lucide/svelte/icons/user-round';
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import * as Field from '@clinks/ui/components/ui/field';
	import * as Alert from '@clinks/ui/components/ui/alert';
	import ToggleChoice from '#lib/components/common/ToggleChoice.svelte';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import { titleSuggestions } from '#lib/features/calendar/title-suggestions';
	import { streetLine } from '@clinks/domain/address';
	import { tick } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import FormField from '#lib/components/common/FormField.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import ContactPicker from '#lib/components/common/ContactPicker.svelte';
	import ConfirmDialog, { type ConfirmRequest } from '#lib/components/common/ConfirmDialog.svelte';
	import { AppointmentFormModel, type AppointmentFields } from '#lib/features/calendar/appointment-form.svelte';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import type { PartyView } from '#lib/data/parties';
	import {
		appointmentKinds,
		appointmentStatuses,
		physioServices,
		spitexServices,
		type Appointment,
	} from '@clinks/domain/types';
	import type { PartyId } from '@clinks/domain/ids';
	import { href, navigate } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		contacts,
		people,
		appointments,
		onSaved,
		selectedId = $bindable(null),
	}: {
		contacts: PartyView[];
		people: Person[];
		appointments: Appointment[];
		onSaved?: (appointment: Appointment) => void;
		/** The marked appointment in the grid; opening one marks it. */
		selectedId?: string | null;
	} = $props();

	const workspace = useWorkspace();
	const session = workspace.session;
	const form = new AppointmentFormModel(workspace);
	let open = $state(false);
	let reserveVisit = $state.raw<Appointment | null>(null);
	const mayManageReserve = $derived(
		session.hasModule('spitex') &&
			session.can('spitex.read') &&
			session.can('spitex.write') &&
			session.can('calendar.write'),
	);
	export function showReserve(visit: Appointment) {
		if (!mayManageReserve || visit.kind !== 'spitex' || visit.tenantId !== session.tenantId) return;
		open = false;
		reserveVisit = visit;
	}
	let showNotes = $state(false);
	let editLocation = $state(false);
	/** With a mouse the title takes focus; on a touch screen that would only pop up the keyboard. */
	const finePointer = new MediaQuery('pointer: fine');
	let confirm = $state<ConfirmRequest | null>(null);
	const canWrite = $derived(session.can('calendar.write'));
	const conflicts = $derived(open ? form.conflicts(appointments) : []);
	const contact = $derived(contacts.find((candidate) => candidate.id === form.value.partyId) ?? null);

	export function show(appointment: Appointment | null, preset: Partial<AppointmentFields> = {}) {
		form.start(appointment, preset);
		showNotes = !!form.value.notes;
		editLocation = false;
		// The opened appointment is the marked one; it stays marked after the dialog closes.
		selectedId = appointment?.id ?? null;
		open = true;
	}

	function confirmDiscard(then: () => void) {
		confirm = {
			title: workspace.t('ui.ws.unsaved.title'),
			description: workspace.t('ui.ws.unsaved.text'),
			confirmLabel: workspace.t('ui.ws.unsaved.discard'),
			destructive: true,
			onConfirm: then,
		};
	}

	function close(next: boolean) {
		if (next) return;
		if (!form.dirty || !canWrite) {
			open = false;
			return;
		}
		confirmDiscard(() => (open = false));
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (form.dropsService || form.dropsWindow) {
			const removed = [
				form.dropsService && workspace.t('ui.ws.calendar.service'),
				form.dropsWindow && workspace.t('ui.ws.calendar.arrival_window'),
			]
				.filter(Boolean)
				.join(', ');
			confirm = {
				title: workspace.t('ui.ws.calendar.change_kind'),
				description: workspace.t('ui.ws.calendar.removed_on_save', { removed }),
				confirmLabel: workspace.t('ui.save'),
				onConfirm: save,
			};
		} else await save();
	}

	async function save() {
		const saved = await form.save();
		if (saved) {
			open = false;
			onSaved?.(saved);
		} else {
			await tick();
			document.querySelector<HTMLElement>('#appointment-form [aria-invalid="true"]')?.focus();
		}
	}

	function askDelete() {
		confirm = {
			title: workspace.t('ui.ws.calendar.delete_title'),
			description: workspace.t('ui.ws.calendar.delete_text'),
			confirmLabel: workspace.t('ui.ws.delete'),
			destructive: true,
			onConfirm: async () => {
				if (await form.remove()) open = false;
			},
		};
	}

	const kindOptions = $derived(
		appointmentKinds
			.filter((kind) =>
				kind === 'physio' ? session.hasModule('physio') : kind === 'spitex' ? session.hasModule('spitex') : true,
			)
			.map((kind) => ({ value: kind, label: workspace.t(`ui.ws.calendar.kind_${kind}`) })),
	);
	const suggestions = $derived(titleSuggestions(form.value.kind, form.value.service).map((key) => workspace.t(key)));
	function careAddressOf(id: PartyId | null) {
		const address = contacts.find((candidate) => candidate.id === id)?.care.address;
		return address ? [streetLine(address), address.city].filter(Boolean).join(', ') : '';
	}
	/** A visit's location defaults to where the client is cared for. */
	const suggestedAddress = $derived(form.value.kind === 'spitex' ? careAddressOf(form.value.partyId) : '');
	const serviceOptions = $derived(
		form.value.kind === 'physio'
			? physioServices.map((service) => ({ value: service, label: workspace.t(`ui.ws.physio.service.${service}`) }))
			: form.value.kind === 'spitex'
				? spitexServices.map((service) => ({ value: service, label: workspace.t(`ui.ws.spitex.service.${service}`) }))
				: [],
	);
</script>

{#snippet title()}
	{form.original ? workspace.t('ui.ws.calendar.edit') : workspace.t('ui.ws.command.new_appointment')}
{/snippet}

{#snippet description()}
	{form.original ? workspace.i18n.dateTime(form.original.start) : workspace.t('ui.ws.calendar.form_text')}
{/snippet}

{#snippet fields()}
	<form id="appointment-form" class="px-5 py-5 sm:px-6" onsubmit={submit} novalidate>
		<fieldset disabled={!canWrite} class="grid gap-5">
			<AppointmentRow icon={Tag}>
				<div class="grid items-end gap-4 sm:grid-cols-[minmax(0,1fr)_11rem]">
					<ToggleChoice
						choice={{
							id: 'a-kind',
							label: workspace.t('ui.ws.calendar.kind'),
							options: kindOptions,
							disabled: !!form.original?.reserveState,
						}}
						value={form.value.kind}
						onchange={(kind) => form.changeKind(kind as AppointmentFields['kind'])}
					/>
					<FormField id="a-status" label={workspace.t('ui.ws.status')}>
						<Choice
							id="a-status"
							bind:value={form.value.status}
							options={appointmentStatuses.map((status) => ({
								value: status,
								label: workspace.t(`ui.ws.appointment.status.${status}`),
							}))}
						/>
					</FormField>
				</div>
			</AppointmentRow>
			<Field.Set class="min-w-0 gap-5">
				<Field.Legend class="sr-only">
					{workspace.t(
						form.value.kind === 'spitex' ? 'ui.ws.calendar.client_activity' : 'ui.ws.calendar.appointment_details',
					)}
				</Field.Legend>
				<AppointmentRow icon={UserRound}>
					<FormField
						id="a-contact"
						label={workspace.t(form.value.kind === 'spitex' ? 'ui.ws.calendar.client' : 'ui.ws.calendar.contact')}
					>
						<ContactPicker
							id="a-contact"
							bind:value={() => form.value.partyId, (id) => form.chooseParty(id, careAddressOf(id))}
							placeholder={form.value.kind === 'spitex' ? workspace.t('ui.ws.calendar.link_client') : undefined}
							{contacts}
						/>
					</FormField>
				</AppointmentRow>
				<AppointmentRow icon={ClipboardList}>
					{#if serviceOptions.length > 0}
						<ToggleChoice
							choice={{
								id: 'a-service',
								label: workspace.t('ui.ws.calendar.service'),
								options: [...serviceOptions, { value: 'none', label: workspace.t('ui.ws.calendar.no_service') }],
							}}
							value={form.value.service ?? 'none'}
							onchange={(value) =>
								(form.value.service = (value === 'none' ? null : value) as AppointmentFields['service'])}
						/>
					{/if}
					<div class="grid gap-1.5">
						<FormField
							id="a-title"
							label={workspace.t(form.value.kind === 'spitex' ? 'ui.ws.spitex.activity' : 'ui.ws.calendar.title')}
							error={form.fields.title}
						>
							<Input
								id="a-title"
								aria-describedby={form.fields.title ? 'a-title-error' : undefined}
								bind:value={form.value.title}
								aria-invalid={!!form.fields.title}
							/>
						</FormField>
						{#if canWrite && suggestions.length > 0}
							<div class="flex flex-wrap gap-1" role="group" aria-label={workspace.t('ui.ws.calendar.quick_pick')}>
								{#each suggestions as text (text)}
									<Button
										variant="ghost"
										size="xs"
										class="text-muted-foreground"
										aria-label={workspace.t('ui.ws.calendar.add_suggestion', { text })}
										onclick={() => form.addSuggestion(text)}
									>
										<Plus />{text}
									</Button>
								{/each}
							</div>
						{/if}
					</div>
				</AppointmentRow>
				{#if showNotes}
					<AppointmentRow icon={StickyNote}>
						<FormField id="a-notes" label={workspace.t('ui.ws.field.notes')}>
							<div class="flex items-start gap-1">
								<Textarea id="a-notes" rows={2} bind:value={form.value.notes} />
								{#if canWrite}<Button
										variant="ghost"
										size="icon"
										aria-label={workspace.t('ui.ws.calendar.remove_note')}
										onclick={() => {
											form.value.notes = '';
											showNotes = false;
										}}
									>
										<X />
									</Button>{/if}
							</div>
						</FormField>
					</AppointmentRow>
				{/if}
			</Field.Set>
			<AppointmentTimePlaceFields {form} {canWrite} bind:editLocation />
			{#if canWrite && (!showNotes || !(editLocation || form.value.location) || (form.value.kind === 'spitex' && !form.windowEnabled))}
				<AppointmentRow>
					<div class="-ms-2 flex flex-wrap gap-1">
						{#if !showNotes}<Button
								variant="ghost"
								size="sm"
								class="text-muted-foreground"
								aria-label={workspace.t('ui.ws.calendar.add_note')}
								onclick={() => (showNotes = true)}
							>
								<Plus />{workspace.t('ui.ws.field.notes')}
							</Button>{/if}
						{#if form.value.kind === 'spitex' && !form.windowEnabled}<Button
								variant="ghost"
								size="sm"
								class="text-muted-foreground"
								aria-label={workspace.t('ui.ws.calendar.add_window')}
								onclick={() => (form.windowEnabled = true)}
							>
								<Plus />{workspace.t('ui.ws.calendar.arrival_window')}
							</Button>{/if}
						{#if !(editLocation || form.value.location)}<Button
								variant="ghost"
								size="sm"
								class="text-muted-foreground"
								aria-label={workspace.t('ui.ws.calendar.add_location')}
								onclick={() =>
									suggestedAddress ? form.chooseParty(form.value.partyId, suggestedAddress) : (editLocation = true)}
							>
								<Plus />{workspace.t('ui.ws.calendar.location')}
							</Button>{/if}
					</div>
				</AppointmentRow>
			{/if}
			<Field.Set class="min-w-0 gap-3">
				<Field.Legend class="sr-only">{workspace.t('ui.ws.calendar.assignment')}</Field.Legend>
				<AppointmentRow icon={Users}>
					<fieldset disabled={!!form.original?.reserveState}>
						<FormField id="a-assignee" label={workspace.t('ui.ws.calendar.assignee')}>
							<div class="flex items-center gap-2">
								<div class="min-w-0 flex-1">
									<Choice
										searchable
										id="a-assignee"
										value={form.value.assigneeId ?? ''}
										options={[
											{
												value: '',
												label: workspace.t(
													form.value.kind === 'spitex' ? 'ui.ws.calendar.open_assign' : 'ui.ws.calendar.unassigned',
												),
											},
											...people.map((person) => ({ value: person.id, label: person.name })),
										]}
										onchange={(value) => (form.value.assigneeId = (value || null) as AppointmentFields['assigneeId'])}
									/>
								</div>
								{#if canWrite && !form.assignedToMe}<Button variant="ghost" size="sm" onclick={() => form.assignToMe()}>
										{workspace.t('ui.ws.calendar.assign_me')}
									</Button>{/if}
							</div>
						</FormField>
					</fieldset>
					{#if mayManageReserve && form.original?.kind === 'spitex'}
						<Button
							type="button"
							variant="outline"
							disabled={form.dirty}
							onclick={() => form.original && showReserve(form.original)}
						>
							{workspace.t('ui.ws.reserve.title')}
						</Button>
						{#if form.dirty}<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.reserve.save_first')}</p>{/if}
					{/if}
					{#if conflicts.length > 0 || form.outsideWindow}
						<Alert.Root class="border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200" role="alert">
							<TriangleAlert />
							<Alert.Description class="text-current">
								{#each conflicts as conflict (conflict.id)}
									<p>
										{workspace.t('ui.ws.calendar.conflict', {
											title: conflict.title,
											from: workspace.i18n.time(conflict.start),
											to: workspace.i18n.time(conflict.end),
										})}
									</p>
								{/each}
								{#if form.outsideWindow}<p>{workspace.t('ui.ws.spitex.outside_window')}</p>{/if}
							</Alert.Description>
						</Alert.Root>
					{/if}
				</AppointmentRow>
			</Field.Set>
		</fieldset>
		{#if form.original}
			<div class="flex flex-wrap gap-2 border-t pt-4">
				{#if contact}<Button variant="outline" size="sm" href={href(`/contacts/${contact.id}`)}>
						<UserRound class="size-4" />{contact.name}
					</Button>{/if}
				{#if contact && session.hasModule('finance') && session.can('finance.write') && !form.original.billedInvoiceId}
					<Button
						variant="outline"
						size="sm"
						disabled={form.dirty}
						title={form.dirty ? workspace.t('ui.ws.calendar.save_before_bill') : undefined}
						onclick={() => navigate(`/finance/invoices/new?appointment=${form.original?.id}`)}
					>
						<ReceiptText class="size-4" />{workspace.t('ui.ws.calendar.bill')}
					</Button>
				{/if}
				{#if form.original.billedInvoiceId}<Button
						variant="ghost"
						size="sm"
						href={href(`/finance/invoices/${form.original.billedInvoiceId}`)}
					>
						<ReceiptText class="size-4" />{workspace.t('ui.ws.calendar.billed')}
					</Button>{/if}
			</div>
		{/if}
	</form>
{/snippet}

{#snippet actions()}
	{#if form.original && canWrite}<Button variant="ghost" class="text-destructive mr-auto" onclick={askDelete}>
			<Trash2 class="size-4" />{workspace.t('ui.ws.delete')}
		</Button>{/if}
	<Button variant="outline" onclick={() => close(false)}>
		{canWrite ? workspace.t('ui.ws.cancel') : workspace.t('ui.ws.close')}
	</Button>
	{#if canWrite}<Button type="submit" form="appointment-form" disabled={form.busy}>
			{workspace.t('ui.save')}
		</Button>{/if}
{/snippet}

<Dialog.Root {open} onOpenChange={close}>
	<Dialog.Content
		closeLabel={workspace.t('ui.ws.close')}
		class="flex max-h-[calc(100dvh_-_2rem)] flex-col overflow-hidden px-0 sm:max-w-2xl"
		onOpenAutoFocus={(event) => {
			if (!finePointer.current) return;
			event.preventDefault();
			document.querySelector<HTMLElement>('#a-title')?.focus();
		}}
	>
		<Dialog.Header class="px-5 pe-12 sm:px-6">
			<div class="flex flex-wrap items-center gap-2.5">
				<Dialog.Title>{@render title()}</Dialog.Title>
				{#if canWrite && conflicts.length > 0}<StatusBadge
						tone="warning"
						label={conflicts.length === 1
							? workspace.t('ui.ws.calendar.conflicts_one')
							: workspace.t('ui.ws.calendar.conflicts_many', { count: conflicts.length })}
					/>{/if}
			</div>
			{#if form.original}<Dialog.Description>{@render description()}</Dialog.Description>{/if}
		</Dialog.Header>
		<div class="min-h-0 flex-1 overflow-y-auto">{@render fields()}</div>
		<Dialog.Footer class="mx-0 shrink-0 flex-row flex-wrap items-center pb-[max(1rem,env(safe-area-inset-bottom))]">
			{@render actions()}
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
<ConfirmDialog bind:request={confirm} />
{#if mayManageReserve && reserveVisit && reserveVisit.tenantId === session.tenantId}
	{#key reserveVisit.id}<ReserveDialog
			visit={appointments.find((a) => a.id === reserveVisit?.id) ?? reserveVisit}
			{people}
			close={() => (reserveVisit = null)}
		/>{/key}
{/if}
