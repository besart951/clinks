import { calendarDateIn } from '@clinks/domain/spitex-release';
import { tenantZone } from '../../state/tenant-day.svelte.ts';
import { canReviewVisits, visitInvoices, unbilledVisit, invoiceCandidate } from './unbilled-visits.ts';
import { invoiceSuggestions, hourlySuggestion, type LineSuggestion } from './invoice-suggestions.ts';
import { toast } from 'svelte-sonner';
import { appointmentCharge, physioPrices } from '@clinks/domain/billing-rates';
import { addDays, daysBetween, toCalendarDate, today } from '@clinks/domain/dates';
import { servicePeriod } from '@clinks/domain/invoicing';
import type { AppointmentId, InvoiceId, PartyId } from '@clinks/domain/ids';
import { invoiceTotals, nextInvoiceNumber } from '@clinks/domain/money';
import { physioServices } from '@clinks/domain/appointments';
import type { Appointment, PhysioService } from '@clinks/domain/appointments';
import type { Invoice, InvoiceLine, PhysioCase, VatRate } from '@clinks/domain/invoices';
import type { CalendarDate } from '@clinks/domain/records';
import { blocksIssuing, boundToRecipient, missingTariffCase } from '@clinks/domain/physio-billing';
import { billingTables, loadBillingSources, PhysioBilling, type BillingSources } from './physio-billing.svelte.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';

type Preset = { partyId: PartyId | null; appointmentId: AppointmentId | null; visits?: AppointmentId[] };

export interface EditorData extends BillingSources {
	appointments: Appointment[];
	invoice: Invoice | null;
}

function blankLine(vatRate: VatRate = 810): InvoiceLine {
	return { description: '', quantity: 1, unitPrice: 0, vatRate };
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
	lines = $state<InvoiceLine[]>([blankLine()]);
	notes = $state('');
	appointmentIds = $state<AppointmentId[]>([]);
	/** Physio billed by tariff: the case data; set with the first tariff line. */
	physioCase = $state<PhysioCase | null>(null);
	readonly physio: PhysioBilling;
	busy = $state(false);
	fields = $state<{ [field: string]: string }>({});
	#initial = $state('');
	#workspace: Workspace;

	dirty = $derived(this.#initial !== '' && this.#snapshot() !== this.#initial);
	totals = $derived(invoiceTotals({ lines: this.lines, payments: [] }));

	constructor(workspace: Workspace, id: InvoiceId | null, preset: Preset) {
		this.#workspace = workspace;
		this.physio = new PhysioBilling(workspace, () => this.resource.data);
		this.resource = new Resource(
			workspace.db,
			[...billingTables, 'appointments', 'visitServices'],
			async () => {
				const spitex = canReviewVisits(workspace.session) && workspace.session.can('finance.write');
				const [billing, candidates, invoice, services] = await Promise.all([
					loadBillingSources(workspace),
					workspace.session.can('calendar.read')
						? workspace.api.appointments.list(invoiceCandidate)
						: Promise.resolve([]),
					id ? workspace.api.invoices.get(id) : Promise.resolve(null),
					spitex ? workspace.api.visitServices.list() : [],
				]);
				const linked = visitInvoices(billing.invoices, id);
				const proofs = new Map(services.map((s) => [s.appointmentId, s.partyId]));
				const now = new Date();
				const appointments = candidates.filter(
					(row) =>
						row.kind !== 'spitex' ||
						(spitex && unbilledVisit(row, now) && proofs.get(row.id) === row.partyId && !linked.has(row.id)),
				);
				return { ...billing, appointments, invoice };
			},
			({ invoice, appointments }) => this.#prepare(invoice, preset, appointments),
		);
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
			physioCase: this.physioCase,
		} as Invoice;
	}

	/** The check of a tariff invoice as it is being edited; empty for any other invoice. */
	physioIssues(draftLabel: string) {
		return this.physio.issues(this.physio.data(this.preview(draftLabel)));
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

	get suggestions(): LineSuggestion[] {
		if (this.resource.status !== 'ready') return [];
		const { session } = this.#workspace;
		const { tenantId } = session;
		const standards = session.hasModule('physio') ? this.#tariffSuggestions() : [];
		const spitex = session.hasModule('spitex') && session.can('spitex.read');
		if (spitex || !standards.length) {
			const label = this.#workspace.t(spitex ? 'ui.ws.invoice.spitex_hour' : 'ui.ws.invoice.service_hour');
			standards.push(hourlySuggestion(label, spitex));
		}
		const partyId = this.partyId;
		const data = this.resource.data;
		const recipient =
			tenantId &&
			partyId &&
			session.hasModule('finance') &&
			session.can('finance.read') &&
			session.can('contacts.read') &&
			data?.contacts.some((p) => p.id === partyId)
				? { tenantId, partyId, asOf: this.issueDate }
				: null;
		return invoiceSuggestions(standards, data?.invoices ?? [], recipient);
	}

	get boundRecipient() {
		return !!this.partyId && boundToRecipient(this);
	}

	/** Called after confirmation when a new draft already belongs to another person. */
	selectRecipient(next: PartyId) {
		if (next === this.partyId) return;
		if (this.boundRecipient) {
			if (this.resource.data?.invoice) return;
			this.lines = [blankLine()];
			this.appointmentIds = [];
			this.notes = '';
			this.physioCase = null;
			this.fields = {};
			this.#periodSet = false;
			this.issueDate = today();
			this.paymentDays = this.#workspace.session.tenant?.invoiceSettings.paymentTermDays ?? 30;
			this.serviceFrom = this.serviceTo = this.issueDate;
		}
		this.partyId = next;
		this.#ensureCase();
	}

	#ensureCase() {
		if (this.partyId && missingTariffCase({ kind: 'invoice', lines: this.lines, physioCase: this.physioCase })) {
			this.physioCase = this.physio.defaultCase(this.partyId);
		}
	}

	addLine(line: InvoiceLine = blankLine(this.lines.at(-1)?.vatRate)) {
		this.lines = [...this.lines.filter((existing) => existing.description || existing.unitPrice), { ...line }];
		this.#ensureCase();
	}

	/** By tariff where the practice has a catalog (flat rates and the usual surcharges), else the fixed prices. */
	#tariffSuggestions(): LineSuggestion[] {
		const me = this.#workspace.session.user?.id ?? null;
		const coded = (['7301', '7311', '7350', '7354'] as const).flatMap((code) => {
			const line = this.physio.line(code, this.issueDate, me, this.physioCase?.law);
			return line ? [{ label: `${code} ${line.description}`, line }] : [];
		});
		if (coded.length) return coded;
		return physioServices.map((service) => ({
			label: this.#workspace.t(`ui.ws.physio.service.${service}`),
			line: this.tariffLine(service),
		}));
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
		if (this.resource.status !== 'ready' || this.appointmentIds.includes(appointment.id)) return;
		this.appointmentIds = [...this.appointmentIds, appointment.id];
		for (const line of this.#linesFor(appointment)) this.addLine(line);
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
			.map((row) => this.#date(row));
		const period = servicePeriod(dates, this.issueDate);
		this.serviceFrom = period.from;
		this.serviceTo = period.to;
	}

	#date(row: Appointment) {
		return row.kind === 'spitex'
			? calendarDateIn(row.start, tenantZone(this.#workspace.session))
			: toCalendarDate(row.start);
	}

	async save(issue: boolean): Promise<Invoice | null> {
		const data = this.resource.data;
		if (!data) return null;
		this.fields = {};
		if (
			this.appointmentIds.some(
				(id) =>
					!data.appointments.some((row) => row.id === id && row.partyId === this.partyId) &&
					!(data.invoice?.partyId === this.partyId && data.invoice?.appointmentIds.includes(id)),
			)
		) {
			toast.error(this.#workspace.t('error.ws.invoice.visit_unavailable'));
			return null;
		}
		const prescriptionId = this.physioCase?.prescriptionId;
		if (prescriptionId && data.prescriptions.some((p) => p.id === prescriptionId && p.partyId !== this.partyId)) {
			toast.error(this.#workspace.t('error.ws.invoice.recipient_mismatch'));
			return null;
		}
		if (this.serviceTo < this.serviceFrom) {
			this.fields = { serviceTo: this.#workspace.t('ui.ws.invoice.service_invalid') };
			toast.error(this.#workspace.t('ui.ws.invoice.service_invalid'));
			return null;
		}
		if (issue && blocksIssuing(this.physioIssues(''))) {
			toast.error(this.#workspace.t('error.ws.physio.issue_blocked'));
			return null;
		}
		this.busy = true;
		const api = this.#workspace.api;
		const draft = {
			partyId: this.partyId as PartyId,
			issueDate: this.issueDate,
			dueDate: addDays(this.issueDate, this.paymentDays),
			lines: $state.snapshot(this.lines).filter((line) => line.description || line.unitPrice),
			physioCase: $state.snapshot(this.physioCase),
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
				for (const appointment of data.appointments.filter(
					(row) => this.appointmentIds.includes(row.id) && this.#workspace.session.can('calendar.write'),
				)) {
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

	#prepare(invoice: Invoice | null, preset: Preset, appointments: Appointment[]) {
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
			this.physioCase = invoice.physioCase ? structuredClone(invoice.physioCase) : null;
			// Older drafts could have a tariff line selected before the recipient.
			if (invoice.kind === 'invoice') this.#ensureCase();
		} else {
			this.paymentDays = this.#workspace.session.tenant?.invoiceSettings.paymentTermDays ?? 30;
			if (preset.visits?.length) {
				const selection = appointments
					.filter((row) => row.kind === 'spitex' && row.partyId === preset.partyId && preset.visits?.includes(row.id))
					.sort((a, b) => a.start.localeCompare(b.start));
				this.partyId = preset.partyId;
				if (selection.length !== preset.visits.length) {
					toast.error(this.#workspace.t('error.ws.invoice.visit_unavailable'));
					this.appointmentIds = preset.visits;
				} else {
					this.appointmentIds = selection.map((row) => row.id);
					this.lines = selection.flatMap((row) => this.#linesFor(row));
					const period = servicePeriod(
						selection.map((row) => this.#date(row)),
						this.issueDate,
					);
					this.serviceFrom = period.from;
					this.serviceTo = period.to;
				}
			} else {
				const appointment = appointments.find((row) => row.id === preset.appointmentId);
				this.partyId = appointment?.partyId ?? preset.partyId;
				if (appointment) {
					this.appointmentIds = [appointment.id];
					this.lines = this.#linesFor(appointment);
					this.serviceFrom = this.serviceTo = this.#date(appointment);
				}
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
			this.physioCase,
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

	/**
	 * What an appointment bills: by tariff (flat rate and surcharges, the case set with the first one) where the
	 * practice has a tariff catalog, else one line at its price.
	 */
	#linesFor(appointment: Appointment): InvoiceLine[] {
		const tariff = this.physio.appointmentLines(appointment, this.physioCase?.law);
		if (!tariff) return [this.#lineFor(appointment)];
		if (!this.physioCase && appointment.partyId) this.physioCase = this.physio.defaultCase(appointment.partyId);
		return tariff;
	}

	#lineFor(appointment: Appointment): InvoiceLine {
		const date = this.#workspace.i18n.date(this.#date(appointment));
		if (appointment.kind === 'physio' && appointment.service && appointment.service in physioPrices) {
			const tariff = this.tariffLine(appointment.service as PhysioService);
			return { ...tariff, description: `${tariff.description} (${date})` };
		}
		const charge = appointmentCharge(appointment);
		return {
			description: `${appointment.title} (${date})`,
			quantity: charge.quantity,
			unitPrice: charge.unitPrice,
			vatRate: appointment.kind === 'spitex' ? 0 : 810,
		};
	}
}
