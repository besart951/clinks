import type { Appointment } from '@clinks/domain/appointments';
import { addDays, daysBetween, today } from '@clinks/domain/dates';
import type { AppointmentId, InvoiceId, PartyId } from '@clinks/domain/ids';
import { newId } from '@clinks/domain/ids';
import type { Invoice, InvoiceLine, PhysioCase, VatRate } from '@clinks/domain/invoices';
import { servicePeriod } from '@clinks/domain/invoicing';
import { invoiceTotals } from '@clinks/domain/money';
import { blocksIssuing, boundToRecipient, missingTariffCase } from '@clinks/domain/physio-billing';
import type { CalendarDate } from '@clinks/domain/records';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { type EditorData, type EditorReader, invoiceResource } from './invoice-data.ts';
import { InvoicePricing } from './invoice-pricing.ts';
import {
	type EditableInvoice,
	type InvoiceSheet,
	type InvoiceWriter,
	type Submission,
	draftProblem,
	submitInvoice,
} from './invoice-submission.ts';
import { type LineSuggestion } from './invoice-suggestions.ts';
import { PhysioBilling } from './physio-billing.ts';

type InvoiceEditorContext = EditorReader &
	InvoiceWriter &
	Pick<Workspace, 't' | 'message' | 'fieldErrors'> & {
		readonly notify: Pick<Workspace['notify'], 'success' | 'error'>;
		readonly session: Pick<Workspace['session'], 'tenant' | 'tenantId' | 'user'>;
		readonly i18n: Pick<Workspace['i18n'], 'date'>;
	};
type Preset = { partyId: PartyId | null; appointmentId: AppointmentId | null; visits?: AppointmentId[] };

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

	readonly #workspace: Pick<InvoiceEditorContext, 'session' | 't' | 'message' | 'fieldErrors' | 'notify'> &
		InvoiceWriter;
	readonly #pricing: InvoicePricing;
	// Background reloads update the catalog, never the revision that the edit was based on.
	#base = $state.raw<Invoice | null>(null);
	readonly #active: () => boolean;
	readonly #previewId = newId<InvoiceId>();

	dirty = $derived(this.#initial !== '' && this.#snapshot() !== this.#initial);
	totals = $derived(invoiceTotals({ lines: this.lines, payments: [] }));

	constructor(workspace: InvoiceEditorContext, id: InvoiceId | null, preset: Preset) {
		this.#workspace = workspace;
		const { tenantId, user } = workspace.session;
		this.#active = () => workspace.session.tenantId === tenantId && workspace.session.user?.id === user?.id;
		this.physio = new PhysioBilling(workspace, () => this.resource.data);

		this.#pricing = new InvoicePricing(workspace, this.physio);
		this.resource = invoiceResource(
			workspace,
			() => this.#base?.id ?? id,
			({ invoice, appointments }) => this.#prepare(invoice, preset, appointments),
		);
	}

	#entered(): EditableInvoice {
		return {
			issueDate: this.issueDate,
			dueDate: addDays(this.issueDate, this.paymentDays),
			lines: this.lines.filter((line) => line.description || line.unitPrice),
			notes: this.notes,
			appointmentIds: this.appointmentIds,
			serviceFrom: this.serviceFrom,
			serviceTo: this.serviceTo,
			physioCase: this.physioCase,
		};
	}

	preview(draftLabel: string): InvoiceSheet {
		const base = this.#base;
		return {
			...this.#entered(),
			kind: 'invoice',
			status: 'draft',
			number: base?.number ?? draftLabel,
			payments: base?.payments ?? [],
			reminders: base?.reminders ?? [],
		};
	}

	physioIssues(draftLabel: string) {
		if (!this.partyId || !this.physioCase) return [];
		const base = this.#base;
		return this.physio.issues(
			this.physio.data({
				...this.#entered(),
				partyId: this.partyId,
				number: base?.number ?? draftLabel,
				id: base?.id ?? this.#previewId,
				payments: base?.payments ?? [],
			}),
		);
	}

	/** A new or legacy draft defaults to its issue date until dates are supplied or a visit is billed. */
	get hasExplicitServicePeriod() {
		const invoice = this.#base;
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
		const { data, status } = this.resource;
		return data && status === 'ready' ? this.#pricing.suggestions(this, data) : [];
	}

	get existing() {
		return this.#base !== null;
	}

	get boundRecipient() {
		return !!this.partyId && boundToRecipient(this);
	}

	/** Called after confirmation when a new draft already belongs to another person. */
	selectRecipient(next: PartyId) {
		if (next === this.partyId) return;
		if (this.boundRecipient) {
			if (this.#base) return;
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
			.map((row) => this.#pricing.date(row));
		const period = servicePeriod(dates, this.issueDate);
		this.serviceFrom = period.from;
		this.serviceTo = period.to;
	}

	#linesFor(appointment: Appointment) {
		const priced = this.#pricing.forAppointment(appointment, this.physioCase);
		this.physioCase = priced.physioCase;
		return priced.lines;
	}

	#failure(key: string, field?: string) {
		const message = this.#workspace.t(key);
		if (field) this.fields = { [field]: message };
		this.#workspace.notify.error(message);
		return null;
	}

	async save(issue: boolean): Promise<Invoice | null> {
		const data = this.resource.data;
		if (!data || this.busy || !this.#active()) return null;
		if (this.#base && this.#base.status !== 'draft') return this.#base;
		this.fields = {};
		if (!this.partyId) return this.#failure('error.ws.required', 'partyId');
		const draft: Submission = {
			...$state.snapshot(this.#entered()),
			partyId: this.partyId,
			status: issue ? 'open' : 'draft',
		};
		const problem = draftProblem(data, this.#base, draft);
		if (problem) return this.#failure(problem.key, problem.field);
		if (issue && blocksIssuing(this.physioIssues(''))) return this.#failure('error.ws.physio.issue_blocked');
		const submitted = this.#snapshot();
		this.busy = true;
		try {
			const { saved, linked } = await submitInvoice(this.#workspace, this.#base, data.appointments, draft);
			if (!this.#active()) return null;
			this.#base = saved;
			this.#initial = submitted;
			if (!linked) this.#workspace.notify.error(this.#workspace.t('error.ws.invoice.calendar_link'));
			else
				this.#workspace.notify.success(
					this.#workspace.t(issue ? 'ui.ws.invoice.issued' : 'ui.ws.invoice.draft_saved', { number: saved.number }),
				);
			return saved;
		} catch (error) {
			if (!this.#active()) return null;
			this.fields = this.#workspace.fieldErrors(error);
			this.#workspace.notify.error(this.#workspace.message(error));
			return null;
		} finally {
			this.busy = false;
		}
	}

	#prepare(invoice: Invoice | null, preset: Preset, appointments: Appointment[]) {
		this.#base = invoice;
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
					this.#workspace.notify.error(this.#workspace.t('error.ws.invoice.visit_unavailable'));
					this.appointmentIds = preset.visits;
				} else {
					this.appointmentIds = selection.map((row) => row.id);
					this.lines = selection.flatMap((row) => this.#linesFor(row));
					const period = servicePeriod(
						selection.map((row) => this.#pricing.date(row)),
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
					this.serviceFrom = this.serviceTo = this.#pricing.date(appointment);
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
			this.appointmentIds,
			this.serviceFrom,
			this.serviceTo,
			this.physioCase,
		]);
	}
}
