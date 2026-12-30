import type { Appointment, PhysioService } from '@clinks/domain/appointments';
import { toCalendarDate } from '@clinks/domain/dates';
import type { PartyId, UserId } from '@clinks/domain/ids';
import type { InvoiceLine, PhysioCase } from '@clinks/domain/invoices';
import type { Prescription } from '@clinks/domain/physio';
import {
	checkPhysioInvoice,
	physioCheckInput,
	type PhysioBillingData,
	type PhysioIssue,
} from '@clinks/domain/physio-billing';
import type { BillingInvoice } from '@clinks/domain/physio-context';
import {
	codePoints,
	codeUnitPrice,
	physioTariffType,
	pointValueOn,
	sessionCode,
	sessionSurcharges,
	type PhysioCode,
	type PhysioLaw,
} from '@clinks/domain/physio-tariff';
import { physioBillingFrom } from '../../data/finance/physio-billing.ts';
import type { Workspace } from '../../workspace-context.ts';
import { type BillingSources } from './billing-data.ts';
import { physioCodeLabels } from './billing-labels.ts';

type PhysioBillingContext = Pick<Workspace, 't'> & { readonly session: Pick<Workspace['session'], 'tenant'> };
/** Resolves tariff positions, default case data and checks against the current sources. */
export class PhysioBilling {
	#workspace: PhysioBillingContext;
	#sources: () => BillingSources | null;

	constructor(workspace: PhysioBillingContext, sources: () => BillingSources | null) {
		this.#workspace = workspace;
		this.#sources = sources;
	}

	get settings() {
		return this.#sources()?.settings;
	}

	/** The point value of the practice's canton on a day; null without a catalog. */
	pointValue(day: string): number | null {
		const settings = this.settings;
		return settings?.canton ? pointValueOn(settings.pointValues, settings.canton, day) : null;
	}

	/** One tariff line of a code on a day by a therapist. */
	line(code: PhysioCode, day: string, providerId: UserId | null, law: PhysioLaw = 'KVG'): InvoiceLine | null {
		const pointValue = this.pointValue(day);
		if (pointValue === null) return null;
		const points = codePoints(code);
		return {
			description: this.#workspace.t(physioCodeLabels[code]),
			quantity: 1,
			unitPrice: codeUnitPrice(code, pointValue),
			vatRate: 0,
			tariff: physioTariffType(law),
			code,
			...(points === null ? {} : { points, pointValue }),
			date: day,
			providerId,
		};
	}

	/** The flat rate of a physio appointment and its surcharges (first treatment, travel); null without a catalog. */
	appointmentLines(appointment: Appointment, law: PhysioLaw = 'KVG'): InvoiceLine[] | null {
		if (appointment.kind !== 'physio' || !appointment.service) return null;
		const service = appointment.service as PhysioService;
		const day = toCalendarDate(appointment.start);
		const codes = [sessionCode(service), ...sessionSurcharges(service)];
		const lines = codes.map((code) => this.line(code, day, appointment.assigneeId, law));
		return lines.every((line) => line !== null) ? lines : null;
	}

	prescriptionsOf(partyId: PartyId | null): Prescription[] {
		return (this.#sources()?.prescriptions ?? [])
			.filter((row) => row.partyId === partyId)
			.sort((a, b) => b.issuedOn.localeCompare(a.issuedOn));
	}

	/** The case of a new invoice: the patient's billing mode and latest prescription, KVG and disease. */
	defaultCase(partyId: PartyId): PhysioCase {
		const party = this.#sources()?.contacts.find((view) => view.id === partyId);
		const prescription = this.prescriptionsOf(partyId)[0] ?? null;
		const gender = party?.aggregate.identity.kind === 'person' ? party.aggregate.identity.person.gender : '';
		return {
			law: 'KVG',
			reason: 'disease',
			prescriptionId: prescription?.id ?? null,
			referrerGln: '',
			diagnosis: prescription?.diagnosis ?? '',
			billingMode: party?.aggregate.facets.patient?.billingMode ?? 'tiers_garant',
			sex: gender === 'female' || gender === 'male' ? gender : null,
		};
	}

	/** The billing data of an invoice (saved or being edited); null when it is not billed by tariff. */
	data(invoice: BillingInvoice): PhysioBillingData | null {
		const sources = this.#sources();
		const tenant = this.#workspace.session.tenant;
		if (!sources || !tenant || !invoice.physioCase) return null;
		const view = (id: string | undefined | null) =>
			sources.contacts.find((party) => party.id === id)?.aggregate ?? null;
		const insurerId = sources.links.find(
			(link) => link.partyId === invoice.partyId && link.kind === 'insurer',
		)?.linkedPartyId;
		return physioBillingFrom({
			invoice,
			tenant,
			settings: sources.settings,
			employees: sources.employees,
			people: sources.people,
			patient: view(invoice.partyId),
			insurer: view(insurerId),
			prescription: sources.prescriptions.find((row) => row.id === invoice.physioCase?.prescriptionId) ?? null,
			invoices: sources.invoices,
		});
	}

	issues(data: PhysioBillingData | null): PhysioIssue[] {
		return data ? checkPhysioInvoice(physioCheckInput(data)) : [];
	}
}
