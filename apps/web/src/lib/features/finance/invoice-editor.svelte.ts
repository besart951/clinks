import { toast } from 'svelte-sonner';
import { addDays, daysBetween, toCalendarDate, today } from '@clinks/domain/dates';
import { servicePeriod } from '@clinks/domain/invoicing';
import type { AppointmentId, InvoiceId, PartyId } from '@clinks/domain/ids';
import { invoiceTotals, nextInvoiceNumber } from '@clinks/domain/money';
import { physioServices } from '@clinks/domain/types';
import type { Appointment, CalendarDate, Invoice, InvoiceLine, PhysioService, VatRate } from '@clinks/domain/types';
import { loadPartyViews, partyTableNames, type PartyView } from '../../data/parties.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';

const physioPrices = { general: 5328, complex: 8436, home: 3774, initial: 5328 } satisfies Record<
	PhysioService,
	number
>;

export interface EditorData {
	contacts: PartyView[];
	invoices: Invoice[];
	appointments: Appointment[];
	invoice: Invoice | null;
}

/** Creating or editing a draft invoice, optionally from finished, unbilled appointments. */
export class InvoiceEditorModel {
	readonly resource: Resource<EditorData>;
	partyId = $state<PartyId | null>(null);
	issueDate = $state(today());
	paymentDays = $state(30);
	/** What the invoice bills (Art. 26 MWSTG); follows the appointments added until someone sets it by hand. */
	serviceFrom = $state(today());
	serviceTo = $state(today());
	#periodSet = false;
	lines = $state<InvoiceLine[]>([{ description: '', quantity: 1, unitPrice: 0, vatRate: 810 }]);
	notes = $state('');
	appointmentIds = $state<AppointmentId[]>([]);
	busy = $state(false);
	fields = $state<{ [field: string]: string }>({});
	#initial = $state('');
	#workspace: Workspace;

	dirty = $derived(
		JSON.stringify([
			this.partyId,
			this.issueDate,
			this.paymentDays,
			this.lines,
			this.notes,
			this.serviceFrom,
			this.serviceTo,
		]) !== this.#initial,
	);
	totals = $derived(invoiceTotals({ lines: this.lines, payments: [] }));

	constructor(
		workspace: Workspace,
		id: InvoiceId | null,
		preset: { partyId: PartyId | null; appointmentId: AppointmentId | null },
	) {
		this.#workspace = workspace;
		this.resource = new Resource(workspace.db, partyTableNames, async () => {
			const [contacts, invoices, appointments, invoice] = await Promise.all([
				workspace.session.can('contacts.read') ? loadPartyViews(workspace) : Promise.resolve([]),
				workspace.api.invoices.list(),
				workspace.session.can('calendar.read')
					? workspace.api.appointments.list(
							(row) => row.billedInvoiceId === null && row.partyId !== null && row.status !== 'cancelled',
						)
					: Promise.resolve([]),
				id ? workspace.api.invoices.get(id) : Promise.resolve(null),
			]);
			if (this.#initial === '') this.#prepare(invoice, preset, appointments);
			return { contacts, invoices, appointments, invoice };
		});
	}

	/** The draft as the recipient will see it; the preview updates with every keystroke. */
	preview(draftLabel: string): Invoice {
		const data = this.resource.data;
		const base = data?.invoice;
		return {
			id: (base?.id ?? 'preview') as InvoiceId,
			tenantId: base?.tenantId ?? this.#workspace.session.tenantId!,
			revision: base?.revision ?? 0,
			createdAt: base?.createdAt ?? new Date().toISOString(),
			updatedAt: base?.updatedAt ?? new Date().toISOString(),
			number: base?.number ?? draftLabel,
			kind: 'invoice',
			partyId: this.partyId as PartyId,
			issueDate: this.issueDate,
			dueDate: addDays(this.issueDate, this.paymentDays),
			status: 'draft',
			lines: this.lines.filter((line) => line.description || line.unitPrice),
			payments: base?.payments ?? [],
			reminderLevel: 0,
			notes: this.notes,
			appointmentIds: this.appointmentIds,
			serviceFrom: this.serviceFrom,
			serviceTo: this.serviceTo,
		} as Invoice;
	}

	/** A new or legacy draft defaults to its issue date until dates are supplied or a visit is billed. */
	get hasExplicitServicePeriod() {
		const invoice = this.resource.data?.invoice;
		return !!(
			invoice?.serviceFrom ||
			invoice?.serviceTo ||
			this.appointmentIds.length ||
			this.serviceFrom !== this.issueDate ||
			this.serviceTo !== this.issueDate
		);
	}

	get unbilled(): Appointment[] {
		return (this.resource.data?.appointments ?? [])
			.filter((appointment) => appointment.partyId === this.partyId && new Date(appointment.start) < new Date())
			.sort((left, right) => left.start.localeCompare(right.start));
	}

	/**
	 * Items one click away: the physio tariffs where that module is on, then what earlier invoices billed most
	 * often (without the visit date an appointment appended).
	 */
	get suggestions(): { label: string; line: InvoiceLine }[] {
		const tariffs = this.#workspace.session.hasModule('physio')
			? physioServices.map((service) => ({
					label: this.#workspace.t(`ui.ws.physio.service.${service}`),
					line: this.tariffLine(service),
				}))
			: [];
		const billed = new Map<string, { line: InvoiceLine; count: number }>();
		for (const invoice of this.resource.data?.invoices ?? [])
			for (const line of invoice.lines) {
				const description = line.description.replace(/\s*\([^)]*\d[^)]*\)$/, '').trim();
				if (!description || tariffs.some((tariff) => tariff.line.description === description)) continue;
				const entry = billed.get(description);
				if (entry) entry.count += 1;
				else billed.set(description, { line: { ...line, description, quantity: 1 }, count: 1 });
			}
		const frequent = [...billed.values()]
			.sort((left, right) => right.count - left.count)
			.map((entry) => ({ label: entry.line.description, line: entry.line }));
		return [...tariffs, ...frequent].slice(0, 6);
	}

	addLine(
		line: InvoiceLine = { description: '', quantity: 1, unitPrice: 0, vatRate: this.lines.at(-1)?.vatRate ?? 810 },
	) {
		this.lines = [...this.lines.filter((existing) => existing.description || existing.unitPrice), { ...line }];
	}

	removeLine(index: number) {
		this.lines = this.lines.filter((_, position) => position !== index);
	}

	setPrice(index: number, francs: string) {
		this.lines[index].unitPrice = Math.round(Number(francs.replace(',', '.').replace(/[^\d.-]/g, '')) * 100) || 0;
	}

	setVat(index: number, rate: string) {
		this.lines[index].vatRate = Number(rate) as VatRate;
	}

	addAppointment(appointment: Appointment) {
		if (this.appointmentIds.includes(appointment.id)) return;
		this.appointmentIds = [...this.appointmentIds, appointment.id];
		this.addLine(this.#lineFor(appointment));
		this.#followAppointments();
	}

	/** The service period by hand; from then on adding appointments no longer moves it. */
	setService(edge: 'from' | 'to', date: CalendarDate) {
		this.#periodSet = true;
		if (edge === 'from') this.serviceFrom = date;
		else this.serviceTo = date;
	}

	#followAppointments() {
		if (this.#periodSet) return;
		const dates = (this.resource.data?.appointments ?? [])
			.filter((row) => this.appointmentIds.includes(row.id))
			.map((row) => toCalendarDate(row.start));
		const period = servicePeriod(dates, this.issueDate);
		this.serviceFrom = period.from;
		this.serviceTo = period.to;
	}

	async save(issue: boolean): Promise<Invoice | null> {
		const data = this.resource.data;
		if (!data) return null;
		this.fields = {};
		if (this.serviceTo < this.serviceFrom) {
			this.fields = { serviceTo: this.#workspace.t('ui.ws.invoice.service_invalid') };
			toast.error(this.#workspace.t('ui.ws.invoice.service_invalid'));
			return null;
		}
		this.busy = true;
		const api = this.#workspace.api;
		const draft = {
			partyId: this.partyId as PartyId,
			issueDate: this.issueDate,
			dueDate: addDays(this.issueDate, this.paymentDays),
			lines: $state.snapshot(this.lines).filter((line) => line.description || line.unitPrice),
			notes: this.notes,
			appointmentIds: [...this.appointmentIds],
			serviceFrom: this.serviceFrom,
			serviceTo: this.serviceTo,
			status: issue ? ('open' as const) : ('draft' as const),
		};
		try {
			const saved = data.invoice
				? await api.invoices.update(data.invoice.id, data.invoice.revision, draft)
				: await api.invoices.create({
						...draft,
						number: this.#workspace.sync
							? ''
							: nextInvoiceNumber(data.invoices, new Date(this.issueDate).getFullYear()),
						kind: 'invoice',
						payments: [],
						reminderLevel: 0,
						reminders: [],
						documentId: null,
						pdfSha256: null,
					});
			if (issue) {
				for (const appointment of data.appointments.filter((row) => this.appointmentIds.includes(row.id))) {
					await api.appointments.update(appointment.id, appointment.revision, {
						billedInvoiceId: saved.id,
						status: 'done',
					});
				}
			}
			this.#initial = this.#snapshot();
			toast.success(
				this.#workspace.t(issue ? 'ui.ws.invoice.issued' : 'ui.ws.invoice.draft_saved', { number: saved.number }),
			);
			return saved;
		} catch (error) {
			this.fields = this.#workspace.fieldErrors(error);
			toast.error(this.#workspace.message(error));
			return null;
		} finally {
			this.busy = false;
		}
	}

	#prepare(
		invoice: Invoice | null,
		preset: { partyId: PartyId | null; appointmentId: AppointmentId | null },
		appointments: Appointment[],
	) {
		if (invoice) {
			this.partyId = invoice.partyId;
			this.issueDate = invoice.issueDate;
			this.paymentDays = Math.max(0, daysBetween(invoice.issueDate, invoice.dueDate));
			this.lines = structuredClone(invoice.lines);
			this.notes = invoice.notes;
			this.appointmentIds = [...invoice.appointmentIds];
			this.serviceFrom = invoice.serviceFrom ?? invoice.issueDate;
			this.serviceTo = invoice.serviceTo ?? invoice.issueDate;
			this.#periodSet = invoice.serviceFrom !== null;
		} else {
			this.paymentDays = this.#workspace.session.tenant?.invoiceSettings.paymentTermDays ?? 30;
			const appointment = appointments.find((row) => row.id === preset.appointmentId);
			this.partyId = appointment?.partyId ?? preset.partyId;
			if (appointment) {
				this.appointmentIds = [appointment.id];
				this.lines = [this.#lineFor(appointment)];
				this.serviceFrom = this.serviceTo = toCalendarDate(appointment.start);
			}
		}
		this.#initial = this.#snapshot();
	}

	#snapshot() {
		return JSON.stringify([
			this.partyId,
			this.issueDate,
			this.paymentDays,
			this.lines,
			this.notes,
			this.serviceFrom,
			this.serviceTo,
		]);
	}

	tariffLine(service: PhysioService): InvoiceLine {
		return {
			description: this.#workspace.t(`ui.ws.invoice.tariff.${service}`),
			unitPrice: physioPrices[service],
			quantity: 1,
			vatRate: 0,
		};
	}

	#lineFor(appointment: Appointment): InvoiceLine {
		const date = this.#workspace.i18n.date(appointment.start);
		if (appointment.kind === 'physio' && appointment.service && appointment.service in physioPrices) {
			const tariff = this.tariffLine(appointment.service as PhysioService);
			return { ...tariff, description: `${tariff.description} (${date})` };
		}
		const hours = (new Date(appointment.end).getTime() - new Date(appointment.start).getTime()) / 3_600_000;
		return {
			description: `${appointment.title} (${date})`,
			quantity: Math.round(hours * 100) / 100,
			unitPrice: appointment.kind === 'spitex' ? 7680 : 12000,
			vatRate: appointment.kind === 'spitex' ? 0 : 810,
		};
	}
}
