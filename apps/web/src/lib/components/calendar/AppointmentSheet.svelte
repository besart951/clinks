<script lang="ts">
	import ReserveDialog from '../spitex/ReserveDialog.svelte';
	import AppointmentTimeFields from './AppointmentTimeFields.svelte';
	import AppointmentLocation from './AppointmentLocation.svelte';
	import AppointmentExtras from './AppointmentExtras.svelte';
	import AppointmentStatusMenu from './AppointmentStatusMenu.svelte';
	import AppointmentRow from './AppointmentRow.svelte';
	import AppointmentValues from './AppointmentValues.svelte';
	import AccessLabel from '#lib/components/common/AccessLabel.svelte';
	import { fieldMode } from '@clinks/domain/field-mode';
	import Tag from '@lucide/svelte/icons/tag';
	import ClipboardList from '@lucide/svelte/icons/clipboard-list';
	import FileText from '@lucide/svelte/icons/file-text';
	import Users from '@lucide/svelte/icons/users';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import ReceiptText from '@lucide/svelte/icons/receipt-text';
	import UserRound from '@lucide/svelte/icons/user-round';
	import UserCheck from '@lucide/svelte/icons/user-check';
	import Plus from '@lucide/svelte/icons/plus';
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
	import Choice from '#lib/components/common/Choice.svelte';
	import ContactPicker from '#lib/components/common/ContactPicker.svelte';
	import ConfirmDialog, { type ConfirmRequest } from '#lib/components/common/ConfirmDialog.svelte';
	import { AppointmentFormModel, type AppointmentFields } from '#lib/features/calendar/appointment-form.svelte';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import type { PartyView } from '#lib/data/parties';
	import { appointmentKinds, physioServices, spitexServices, type Appointment } from '@clinks/domain/appointments';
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
	/** With a mouse the title takes focus; on a touch screen that would only pop up the keyboard. */
	const finePointer = new MediaQuery('pointer: fine');
	let confirm = $state<ConfirmRequest | null>(null);
	/** Who only reads the calendar sees the appointment as text, not as a locked form. */
	const canWrite = $derived(fieldMode(session, 'calendar.write') === 'edit');
	const reading = $derived(!canWrite && !!form.original);
	const conflicts = $derived(open ? form.conflicts(appointments) : []);
	const contact = $derived(contacts.find((candidate) => candidate.id === form.value.partyId) ?? null);

	export function show(appointment: Appointment | null, preset: Partial<AppointmentFields> = {}) {
		form.start(appointment, preset);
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
	/** A meeting names its subject; a contact is asked for only once one is linked. */
	const showContact = $derived(form.value.kind !== 'meeting' || !!form.value.partyId);
	const serviceOptions = $derived(
		form.value.kind === 'physio'
			? physioServices.map((service) => ({ value: service, label: workspace.t(`ui.ws.physio.service.${service}`) }))
			: form.value.kind === 'spitex'
				? spitexServices.map((service) => ({ value: service, label: workspace.t(`ui.ws.spitex.service.${service}`) }))
				: [],
	);
</script>

{#snippet title()}
	{workspace.t(
		reading ? 'ui.ws.calendar.view_title' : form.original ? 'ui.ws.calendar.edit' : 'ui.ws.command.new_appointment',
	)}
{/snippet}

{#snippet description()}
	{form.original ? workspace.i18n.dateTime(form.original.start) : workspace.t('ui.ws.calendar.form_text')}
{/snippet}

{#snippet fields()}
	{#if reading && form.original}
		<AppointmentValues
			appointment={form.original}
			contact={contact?.name ?? null}
			assignee={people.find((person) => person.id === form.original?.assigneeId)?.name ?? null}
		/>
		<div class="px-6 pb-5">{@render links()}</div>
	{:else}
		<form id="appointment-form" class="px-6 py-5" onsubmit={submit} novalidate>
			<fieldset disabled={form.busy} class="grid gap-5">
				<AppointmentRow icon={Tag}>
					<ToggleChoice
						choice={{
							id: 'a-kind',
							label: workspace.t('ui.ws.calendar.kind'),
							options: kindOptions,
							look: 'segmented',
							quiet: true,
							disabled: !!form.original?.reserveState,
						}}
						value={form.value.kind}
						onchange={(kind) => form.changeKind(kind as AppointmentFields['kind'])}
					/>
				</AppointmentRow>
				{#if showContact}
					<AppointmentRow icon={UserRound}>
						<div class="grid gap-1.5">
							<label for="a-contact" class="text-muted-foreground text-xs font-medium">
								{workspace.t(form.value.kind === 'spitex' ? 'ui.ws.calendar.client' : 'ui.ws.calendar.contact')}
							</label>
							<ContactPicker
								id="a-contact"
								bind:value={() => form.value.partyId, (id) => form.chooseParty(id, careAddressOf(id))}
								placeholder={form.value.kind === 'spitex' ? workspace.t('ui.ws.calendar.link_client') : undefined}
								{contacts}
							/>
						</div>
					</AppointmentRow>
				{/if}
				<AppointmentRow icon={serviceOptions.length > 0 ? ClipboardList : FileText}>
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
						<label for="a-title" class="text-muted-foreground text-xs font-medium">
							{workspace.t(form.value.kind === 'spitex' ? 'ui.ws.spitex.activity' : 'ui.ws.calendar.title')}
						</label>
						<Input
							id="a-title"
							aria-describedby={form.fields.title ? 'a-title-error' : undefined}
							aria-invalid={!!form.fields.title}
							bind:value={form.value.title}
						/>
						{#if form.fields.title}<p id="a-title-error" class="text-destructive text-xs" aria-live="polite">
								{form.fields.title}
							</p>{/if}
						{#if suggestions.length > 0}
							<!-- Always shown: quick picks that appear on hover push the fields below around. -->
							<div class="flex flex-wrap gap-1.5" role="group" aria-label={workspace.t('ui.ws.calendar.quick_pick')}>
								{#each suggestions as text (text)}
									<Button
										variant="outline"
										size="xs"
										class="text-muted-foreground hover:text-foreground pointer-coarse:min-h-9"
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
				<AppointmentTimeFields {form} />
				<AppointmentLocation {form} clientAddress={suggestedAddress} />
				<AppointmentExtras {form} />
				<div class="border-t pt-4">
					<AppointmentRow icon={Users}>
						<fieldset disabled={!!form.original?.reserveState}>
							<div class="grid gap-1.5">
								<div class="flex min-h-6 items-center justify-between gap-2">
									<label for="a-assignee" class="text-muted-foreground text-xs font-medium">
										{workspace.t('ui.ws.calendar.assignee')}
									</label>
									{#if !form.assignedToMe}<Button
											variant="ghost"
											size="xs"
											class="text-muted-foreground"
											onclick={() => form.assignToMe()}
										>
											<UserCheck />{workspace.t('ui.ws.calendar.assign_me')}
										</Button>{/if}
								</div>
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
							{#if form.dirty}<p class="text-muted-foreground text-xs">
									{workspace.t('ui.ws.reserve.save_first')}
								</p>{/if}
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
				</div>
			</fieldset>
			{@render links()}
		</form>
	{/if}
{/snippet}

{#snippet links()}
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
		class="flex max-h-[calc(100dvh_-_2rem)] flex-col gap-0 overflow-hidden px-0 sm:max-w-[34rem]"
		onOpenAutoFocus={(event) => {
			if (!finePointer.current) return;
			event.preventDefault();
			document.querySelector<HTMLElement>('#a-title')?.focus();
		}}
	>
		<Dialog.Header class="border-b px-6 pe-12 pb-4">
			<div class="flex flex-wrap items-center gap-2.5">
				<Dialog.Title>{@render title()}</Dialog.Title>
				{#if canWrite && conflicts.length > 0}<StatusBadge
						tone="warning"
						label={conflicts.length === 1
							? workspace.t('ui.ws.calendar.conflicts_one')
							: workspace.t('ui.ws.calendar.conflicts_many', { count: conflicts.length })}
					/>{/if}
				<span class="ms-auto">
					{#if canWrite}<AppointmentStatusMenu {form} />{:else if reading}<AccessLabel access="view" />{/if}
				</span>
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
