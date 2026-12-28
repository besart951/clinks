import { toCalendarDate } from '@clinks/domain/dates';
import type { PartyId, PrescriptionId, UserId } from '@clinks/domain/ids';
import {
	checkPhysioInvoice,
	physioCheckInput,
	type PhysioBillingData,
	type PhysioCheck,
	type PhysioIssue,
} from '@clinks/domain/physio-billing';
import {
	codeUnitPrice,
	physioTariffType,
	pointValueOn,
	sessionCode,
	sessionSurcharges,
	type PhysioCode,
	type PhysioLaw,
	type TreatmentReason,
	codePoints,
} from '@clinks/domain/physio-tariff';
import type { Appointment, PhysioService } from '@clinks/domain/appointments';
import type { Invoice, InvoiceLine, PhysioCase } from '@clinks/domain/invoices';
import type { Prescription } from '@clinks/domain/physio';
import { physioBillingFrom } from '../../data/physio-billing.ts';
import { loadPartyViews, partyTableNames, type PartyView } from '../../data/parties.ts';
import type { Person } from '../../data/workspace-api.ts';
import type { Workspace } from '../../workspace.svelte.ts';
import type { PhysioTariffSettings } from '@clinks/domain/physio-tariff';
import type { EmployeeFacet } from '@clinks/domain/party-facets';
import type { PartyLink } from '@clinks/domain/party-links';

/** The tariff positions as the invoice names them, in the workspace's language. */
export const physioCodeLabels = {
	'7301': 'ui.ws.tariff.general',
	'7311': 'ui.ws.tariff.complex',
	'7313': 'ui.ws.tariff.hippo',
	'7330': 'ui.ws.tariff.group',
	'7340': 'ui.ws.tariff.mtt',
	'7350': 'ui.ws.tariff.first',
	'7351': 'ui.ws.tariff.children',
	'7352': 'ui.ws.tariff.pool',
	'7353': 'ui.ws.tariff.hippo_site',
	'7354': 'ui.ws.tariff.travel',
	'7361': 'ui.ws.tariff.material',
	'7362': 'ui.ws.tariff.probe_vaginal',
	'7363': 'ui.ws.tariff.probe_anal',
} as const satisfies Record<PhysioCode, string>;

export const physioLawLabels = {
	KVG: 'ui.ws.physio_billing.law_kvg',
	UVG: 'ui.ws.physio_billing.law_uvg',
	IVG: 'ui.ws.physio_billing.law_ivg',
	MVG: 'ui.ws.physio_billing.law_mvg',
	VVG: 'ui.ws.physio_billing.law_vvg',
} as const satisfies Record<PhysioLaw, string>;

export const treatmentReasonLabels = {
	disease: 'ui.ws.reclaim.reason_disease',
	accident: 'ui.ws.reclaim.reason_accident',
	maternity: 'ui.ws.reclaim.reason_maternity',
	prevention: 'ui.ws.reclaim.reason_prevention',
	birthdefect: 'ui.ws.reclaim.reason_birthdefect',
	unknown: 'ui.ws.reclaim.reason_unknown',
} as const satisfies Record<TreatmentReason, string>;

export const physioCheckLabels = {
	practice_gln: 'ui.ws.physio_billing.check_practice_gln',
	practice_zsr: 'ui.ws.physio_billing.check_practice_zsr',
	provider_gln: 'ui.ws.physio_billing.check_provider_gln',
	insured_id: 'ui.ws.physio_billing.check_insured_id',
	ahv_number: 'ui.ws.physio_billing.check_ahv_number',
	patient_birthdate: 'ui.ws.physio_billing.check_patient_birthdate',
	patient_sex: 'ui.ws.physio_billing.check_patient_sex',
	prescription_missing: 'ui.ws.physio_billing.check_prescription_missing',
	prescription_dates: 'ui.ws.physio_billing.check_prescription_dates',
	prescription_start: 'ui.ws.physio_billing.check_prescription_start',
	sessions_exceeded: 'ui.ws.physio_billing.check_sessions_exceeded',
	two_sessions: 'ui.ws.physio_billing.check_two_sessions',
	surcharge_alone: 'ui.ws.physio_billing.check_surcharge_alone',
	first_treatment_twice: 'ui.ws.physio_billing.check_first_treatment_twice',
	probes_together: 'ui.ws.physio_billing.check_probes_together',
	referrer_gln: 'ui.ws.physio_billing.check_referrer_gln',
	diagnosis: 'ui.ws.physio_billing.check_diagnosis',
	intermediary_needed: 'ui.ws.physio_billing.check_intermediary_needed',
	line_amount: 'ui.ws.physio_billing.check_line_amount',
} as const satisfies Record<PhysioCheck, string>;

/** Where an issue is corrected: a field of the case on the invoice, or a page elsewhere. */
export const issueTargets = {
	practice: { path: '/settings/tariffs' },
	provider: { path: '/settings/team' },
	patient: { contact: true },
	prescription: { anchor: 'physio-prescription' },
	case: { anchor: 'physio-case' },
	lines: { anchor: 'invoice-lines' },
} as const satisfies Record<PhysioIssue['field'], { path: string } | { anchor: string } | { contact: true }>;

export type BillingSources = {
	settings: PhysioTariffSettings | undefined;
	employees: EmployeeFacet[];
	people: Person[];
	contacts: PartyView[];
	links: PartyLink[];
	prescriptions: Prescription[];
	invoices: Invoice[];
};

export const billingTables = [
	...partyTableNames,
	'invoices',
	'physioTariffSettings',
	'prescriptions',
	'partyLinks',
] as const;

/** One snapshot for the document and the editor. An empty catalogue is meaningful only after a successful read. */
export async function loadBillingSources(workspace: Workspace): Promise<BillingSources> {
	const { api, session } = workspace;
	const physio = session.hasModule('physio');
	const [contacts, invoices, settings, employees, people, links, prescriptions] = await Promise.all([
		session.can('contacts.read') ? loadPartyViews(workspace) : [],
		api.invoices.list(),
		physio ? api.physioTariffSettings.list() : [],
		physio ? api.employeeFacets.list().catch(() => []) : [],
		physio ? api.people() : [],
		physio ? api.partyLinks.list().catch(() => []) : [],
		physio && session.can('physio.read') ? api.prescriptions.list() : [],
	]);
	return { contacts, invoices, settings: settings[0], employees, people, links, prescriptions };
}

/**
 * Physio billing by tariff on an invoice: the tariff lines of an appointment, the case data's defaults, the check
 * before sending, and the generalInvoice XML and Rückforderungsbeleg to download.
 */
export class PhysioBilling {
	#workspace: Workspace;
	#sources: () => BillingSources | null;

	constructor(workspace: Workspace, sources: () => BillingSources | null) {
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
		return lines.every((line) => line !== null) ? (lines as InvoiceLine[]) : null;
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
			prescriptionId: (prescription?.id ?? null) as PrescriptionId | null,
			referrerGln: '',
			diagnosis: prescription?.diagnosis ?? '',
			billingMode: party?.aggregate.facets.patient?.billingMode ?? 'tiers_garant',
			sex: gender === 'female' || gender === 'male' ? gender : null,
		};
	}

	/** The billing data of an invoice (saved or being edited); null when it is not billed by tariff. */
	data(
		invoice: Parameters<typeof physioBillingFrom>[0]['invoice'] & { partyId: PartyId | null },
	): PhysioBillingData | null {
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

	async downloadXml(data: PhysioBillingData) {
		const { physioGeneralInvoiceXml } = await import('@clinks/invoice-xml/physio');
		const xml = physioGeneralInvoiceXml(data, new Date());
		const name = `generalInvoice ${data.invoice.number}.xml`.replace(/[^\p{L}\p{N} ._-]/gu, '-');
		this.#workspace.platform.files.save(new File([xml], name, { type: 'application/xml' }), name);
	}

	/** The Rückforderungsbeleg as it will be archived: rendered here for a draft, the same layout as the server's. */
	async downloadReclaim(data: PhysioBillingData, invoice: Invoice) {
		const tenant = this.#workspace.session.tenant;
		if (!tenant) return;
		const [{ renderInvoicePdf }, { physioReclaim }, { browserPdfAssets }] = await Promise.all([
			import('@clinks/invoice-pdf/render'),
			import('@clinks/invoice-pdf/reclaim'),
			import('../../data/invoice-pdf-assets.ts'),
		]);
		const t = (key: string, params?: Record<string, string | number>) => this.#workspace.t(key, params);
		const reclaim = physioReclaim(data, t, (value) => this.#workspace.i18n.date(value));
		const party = this.#sources()?.contacts.find((view) => view.id === invoice.partyId);
		const bytes = await renderInvoicePdf(
			{
				tenant,
				recipient: party
					? { name: party.billing.displayName, address: party.billing.address ?? data.patient.address }
					: null,
				invoice,
				reclaim,
				locale: tenant.locale === 'en-US' ? 'en-US' : 'de-CH',
				t,
			},
			await browserPdfAssets(),
		);
		const name = `${reclaim.title} ${invoice.number}.pdf`.replace(/[^\p{L}\p{N} ._-]/gu, '-');
		this.#workspace.platform.files.save(new File([new Uint8Array(bytes)], name, { type: 'application/pdf' }), name);
	}
}
