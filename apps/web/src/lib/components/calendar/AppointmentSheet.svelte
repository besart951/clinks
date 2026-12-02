<script lang="ts">
	import ReserveDialog from '../spitex/ReserveDialog.svelte';
	import AppointmentTimePlaceFields from './AppointmentTimePlaceFields.svelte';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import ReceiptText from '@lucide/svelte/icons/receipt-text';
	import UserRound from '@lucide/svelte/icons/user-round';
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
	import { appointmentKinds, physioServices, spitexServices, type Appointment } from '@clinks/domain/types';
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
	let showService = $state(false);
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
		showService = !!form.value.service;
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
	<form id="appointment-form" class="space-y-4 px-4" onsubmit={submit} novalidate>
		<fieldset disabled={!canWrite} class="space-y-4">
			<div class="grid grid-cols-2 gap-3">
				<fieldset class="min-w-0" disabled={!!form.original?.reserveState}>
					<FormField id="a-kind" label={workspace.t('ui.ws.calendar.kind')}>
						<Choice
							id="a-kind"
							value={form.value.kind}
							options={appointmentKinds
								.filter((kind) =>
									kind === 'physio'
										? session.hasModule('physio')
										: kind === 'spitex'
											? session.hasModule('spitex')
											: true,
								)
								.map((kind) => ({ value: kind, label: workspace.t(`ui.ws.calendar.kind_${kind}`) }))}
							onchange={(kind) => {
								form.changeKind(kind as AppointmentFields['kind']);
								showService = !!form.value.service;
							}}
						/>
					</FormField>
				</fieldset>
				<FormField id="a-status" label={workspace.t('ui.ws.status')}>
					<Choice
						id="a-status"
						bind:value={form.value.status}
						options={(['planned', 'confirmed', 'done', 'cancelled'] as const).map((status) => ({
							value: status,
							label: workspace.t(`ui.ws.appointment.status.${status}`),
						}))}
					/>
				</FormField>
			</div>
			<fieldset class="min-w-0 space-y-3 border-t pt-3">
				<legend class="pe-2 text-sm font-semibold">
					{workspace.t(
						form.value.kind === 'spitex' ? 'ui.ws.calendar.client_activity' : 'ui.ws.calendar.appointment_details',
					)}
				</legend>
				<FormField
					id="a-contact"
					label={workspace.t(form.value.kind === 'spitex' ? 'ui.ws.calendar.client' : 'ui.ws.calendar.contact')}
				>
					<ContactPicker
						id="a-contact"
						bind:value={form.value.partyId}
						placeholder={form.value.kind === 'spitex' ? workspace.t('ui.ws.calendar.link_client') : undefined}
						{contacts}
					/>
				</FormField>
				<FormField
					id="a-title"
					label={workspace.t(form.value.kind === 'spitex' ? 'ui.ws.spitex.activity' : 'ui.ws.calendar.title')}
					hint={form.value.kind === 'spitex' ? workspace.t('ui.ws.spitex.activity_hint') : undefined}
					error={form.fields.title}
				>
					<Input
						id="a-title"
						aria-describedby={form.fields.title
							? 'a-title-error'
							: form.value.kind === 'spitex'
								? 'a-title-hint'
								: undefined}
						bind:value={form.value.title}
						aria-invalid={!!form.fields.title}
					/>
				</FormField>
				{#if serviceOptions.length > 0}
					{#if showService}
						<FormField id="a-service" label={workspace.t('ui.ws.calendar.service')}>
							<Choice
								searchable
								id="a-service"
								value={form.value.service ?? ''}
								options={[{ value: '', label: workspace.t('ui.ws.calendar.no_service') }, ...serviceOptions]}
								placeholder={workspace.t('ui.ws.calendar.choose_service')}
								onchange={(value) => (form.value.service = (value || null) as AppointmentFields['service'])}
							/>
						</FormField>
					{:else if canWrite}<Button type="button" variant="outline" size="sm" onclick={() => (showService = true)}>
							{workspace.t('ui.ws.calendar.add_service')}
						</Button>{/if}{/if}
				{#if showNotes}
					<FormField id="a-notes" label={workspace.t('ui.ws.field.notes')}>
						<Textarea id="a-notes" rows={3} bind:value={form.value.notes} />
					</FormField>
				{:else if canWrite}<Button variant="outline" size="sm" onclick={() => (showNotes = true)}>
						{workspace.t('ui.ws.calendar.add_note')}
					</Button>{/if}
			</fieldset>
			<AppointmentTimePlaceFields {form} {contact} {canWrite} bind:editLocation />
			<fieldset class="min-w-0 space-y-3 border-t pt-3">
				<legend class="pe-2 text-sm font-semibold">{workspace.t('ui.ws.calendar.assignment')}</legend>
				<fieldset disabled={!!form.original?.reserveState}>
					<FormField id="a-assignee" label={workspace.t('ui.ws.calendar.assignee')}>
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
					<div
						class="space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200"
						role="alert"
					>
						{#each conflicts as conflict (conflict.id)}
							<p class="flex items-start gap-2">
								<TriangleAlert class="mt-0.5 size-4 shrink-0" />{workspace.t('ui.ws.calendar.conflict', {
									title: conflict.title,
									from: workspace.i18n.time(conflict.start),
									to: workspace.i18n.time(conflict.end),
								})}
							</p>
						{/each}
						{#if form.outsideWindow}<p class="flex items-start gap-2">
								<TriangleAlert class="mt-0.5 size-4 shrink-0" />{workspace.t('ui.ws.spitex.outside_window')}
							</p>{/if}
					</div>
				{/if}
			</fieldset>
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
		class="flex max-h-[calc(100dvh_-_2rem)] flex-col overflow-hidden px-0 sm:max-w-xl"
		onOpenAutoFocus={(event) => {
			if (!finePointer.current) return;
			event.preventDefault();
			document.querySelector<HTMLElement>('#a-title')?.focus();
		}}
	>
		<Dialog.Header class="px-4 pe-12">
			<Dialog.Title>{@render title()}</Dialog.Title>
			<Dialog.Description>{@render description()}</Dialog.Description>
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
