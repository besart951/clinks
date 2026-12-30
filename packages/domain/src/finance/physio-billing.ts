import { isValidAhv } from '../formats/identifiers.ts';
import { addDays } from '../shared/dates.ts';
import type { UserId } from '../shared/ids.ts';
import {
	codePoints,
	codeUnitPrice,
	firstTreatmentCode,
	isPhysioCode,
	isValidGln,
	isValidZsr,
	physioTariff,
	physioTariffType,
	probeCodes,
	type PhysioCode,
	type PhysioPosition,
} from '../physio/physio-tariff.ts';
import type { Invoice, InvoiceLine, PhysioCase } from './invoices.ts';
import type { Prescription } from '../physio/physio.ts';
import type { CalendarDate } from '../shared/records.ts';
import type { Address } from '../shared/address.ts';

/**
 * What the check before sending finds. An error blocks the invoice from being issued; a warning is shown and
 * may stand. Each issue names the place it is corrected (`field`), and the line it is about.
 */
export const physioChecks = [
	'practice_gln',
	'practice_zsr',
	'provider_gln',
	'insured_id',
	'ahv_number',
	'patient_birthdate',
	'patient_sex',
	'prescription_missing',
	'prescription_dates',
	'prescription_start',
	'sessions_exceeded',
	'two_sessions',
	'surcharge_alone',
	'first_treatment_twice',
	'probes_together',
	'referrer_gln',
	'diagnosis',
	'intermediary_needed',
	'line_amount',
] as const;
export type PhysioCheck = (typeof physioChecks)[number];

export type PhysioIssue = {
	check: PhysioCheck;
	severity: 'error' | 'warning';
	field: 'practice' | 'provider' | 'patient' | 'prescription' | 'case' | 'lines';
	line?: number;
};

/** The physio practice and its therapists, as Settings › Tarifkatalog and the employee facets hold them. */
export type PhysioBiller = { gln: string; zsr: string; providers: ReadonlyMap<UserId, { gln: string; zsr: string }> };

export type PhysioCheckInput = {
	physioCase: PhysioCase;
	biller: PhysioBiller;
	patient: { ahvNumber: string; insuranceNumber: string; birthday: CalendarDate | null };
	prescription: Prescription | null;
	/** Sessions of this prescription already billed on other invoices. */
	sessionsBefore: number;
	lines: readonly InvoiceLine[];
};

/** A different recipient needs their own draft once an appointment or clinical details are attached. */
export function boundToRecipient(invoice: Pick<Invoice, 'appointmentIds' | 'physioCase' | 'lines'>): boolean {
	return !!invoice.physioCase || invoice.appointmentIds.length > 0 || invoice.lines.some((line) => !!line.code);
}

export function missingTariffCase(invoice: Pick<Invoice, 'kind' | 'physioCase' | 'lines'>): boolean {
	return invoice.kind === 'invoice' && !invoice.physioCase && invoice.lines.some((line) => !!line.code);
}

/** A line's code if it is a tariff line. */
function codeOf(line: InvoiceLine): PhysioCode | null {
	return line.code && isPhysioCode(line.code) ? line.code : null;
}

/** Sessions on the lines: session flat rates, counted by their quantity. */
export function sessionCount(lines: readonly InvoiceLine[]): number {
	return lines.reduce((total, line) => {
		const code = codeOf(line);
		return code && physioTariff[code].kind === 'session' ? total + line.quantity : total;
	}, 0);
}

/** The tariff of a line as the server recomputes it: a known code, its points and the amount from them. */
export function tariffLineValid(line: InvoiceLine): boolean {
	if (line.code === undefined) return true;
	const code = codeOf(line);
	if (!code || !Number.isInteger(line.quantity) || line.quantity < 1) return false;
	const position: PhysioPosition = physioTariff[code];
	if (position.kind === 'session' || position.kind === 'surcharge')
		return (
			line.points === codePoints(code) &&
			typeof line.pointValue === 'number' &&
			Number.isInteger(line.pointValue) &&
			line.pointValue > 0 &&
			line.unitPrice === codeUnitPrice(code, line.pointValue)
		);
	if (position.kind === 'fixed') return line.unitPrice === position.amount;
	return line.unitPrice >= 0 && line.unitPrice % 5 === 0;
}

/** Checks an invoice for physiotherapy before it is sent: required data, the prescription and the tariff rules. */
export function checkPhysioInvoice(input: PhysioCheckInput): PhysioIssue[] {
	const issues: PhysioIssue[] = [];
	const add = (issue: PhysioIssue) => issues.push(issue);
	const { physioCase, biller, patient, lines } = input;

	if (!isValidGln(biller.gln)) add({ check: 'practice_gln', severity: 'error', field: 'practice' });
	if (physioCase.law !== 'VVG' && !isValidZsr(biller.zsr))
		add({ check: 'practice_zsr', severity: 'error', field: 'practice' });
	lines.forEach((line, index) => {
		if (!codeOf(line)) return;
		if (!tariffLineValid(line)) add({ check: 'line_amount', severity: 'error', field: 'lines', line: index });
		const provider = line.providerId ? biller.providers.get(line.providerId) : undefined;
		if (!provider || !isValidGln(provider.gln))
			add({ check: 'provider_gln', severity: 'error', field: 'provider', line: index });
	});

	if (!patient.insuranceNumber.trim()) add({ check: 'insured_id', severity: 'error', field: 'patient' });
	if (patient.ahvNumber.trim() && !isValidAhv(patient.ahvNumber))
		add({ check: 'ahv_number', severity: 'warning', field: 'patient' });
	if (!patient.birthday) add({ check: 'patient_birthdate', severity: 'error', field: 'patient' });
	if (!physioCase.sex) add({ check: 'patient_sex', severity: 'error', field: 'case' });

	checkPrescription(input, add);
	checkCumulation(lines, add);

	if (physioCase.referrerGln && !isValidGln(physioCase.referrerGln))
		add({ check: 'referrer_gln', severity: 'warning', field: 'case' });
	if (!physioCase.diagnosis.trim()) add({ check: 'diagnosis', severity: 'warning', field: 'case' });
	if (physioCase.billingMode === 'tiers_payant')
		add({ check: 'intermediary_needed', severity: 'warning', field: 'case' });
	return issues;
}

/** Art. 5 KLV: a prescription covers at most its sessions (nine), the first within five weeks of it. */
function checkPrescription(input: PhysioCheckInput, add: (issue: PhysioIssue) => void) {
	const { prescription, lines, sessionsBefore } = input;
	if (!prescription) {
		if (input.physioCase.law !== 'VVG')
			add({ check: 'prescription_missing', severity: 'error', field: 'prescription' });
		return;
	}
	const dates = lines.flatMap((line) => (codeOf(line) && line.date ? [line.date] : [])).sort();
	if (dates.some((date) => date < prescription.issuedOn || date > prescription.validUntil))
		add({ check: 'prescription_dates', severity: 'error', field: 'prescription' });
	if (sessionsBefore === 0 && dates[0] && dates[0] > addDays(prescription.issuedOn, 35))
		add({ check: 'prescription_start', severity: 'warning', field: 'prescription' });
	if (sessionsBefore + sessionCount(lines) > prescription.sessionsPrescribed)
		add({ check: 'sessions_exceeded', severity: 'error', field: 'prescription' });
}

/** The tariff's combination rules, day by day: one flat rate, surcharges only with their flat rates. */
function checkCumulation(lines: readonly InvoiceLine[], add: (issue: PhysioIssue) => void) {
	const byDay = new Map<CalendarDate | '', { code: PhysioCode; index: number; quantity: number }[]>();
	lines.forEach((line, index) => {
		const code = codeOf(line);
		if (!code) return;
		const day = line.date ?? '';
		byDay.set(day, [...(byDay.get(day) ?? []), { code, index, quantity: line.quantity }]);
	});
	for (const entries of byDay.values()) {
		const sessions = entries.filter((entry) => physioTariff[entry.code].kind === 'session');
		// Two flat rates a day need a second treatment expressly prescribed: shown, not blocked.
		if (sessions.reduce((total, entry) => total + entry.quantity, 0) > 1)
			add({
				check: 'two_sessions',
				severity: 'warning',
				field: 'lines',
				line: sessions[1]?.index ?? sessions[0].index,
			});
		for (const entry of entries) {
			const position: PhysioPosition = physioTariff[entry.code];
			if (position.kind === 'session') continue;
			if (!sessions.some((session) => position.with.includes(session.code)))
				add({ check: 'surcharge_alone', severity: 'error', field: 'lines', line: entry.index });
		}
	}
	const first = lines.flatMap((line, index) =>
		line.code === firstTreatmentCode ? [{ index, quantity: line.quantity }] : [],
	);
	if (first.reduce((total, entry) => total + entry.quantity, 0) > 1)
		add({ check: 'first_treatment_twice', severity: 'error', field: 'lines', line: first.at(-1)!.index });
	const probes = lines.flatMap((line, index) =>
		(probeCodes as readonly string[]).includes(line.code ?? '')
			? [{ index, code: line.code, year: line.date?.slice(0, 4) }]
			: [],
	);
	for (const probe of probes)
		if (probes.some((other) => other.index !== probe.index && other.year === probe.year)) {
			add({ check: 'probes_together', severity: 'error', field: 'lines', line: probe.index });
			break;
		}
}

/** Errors block issuing the invoice; warnings do not. */
export function blocksIssuing(issues: readonly PhysioIssue[]): boolean {
	return issues.some((issue) => issue.severity === 'error');
}

/** The tariff type of the invoice's lines, from the case's law. */
export function linesTariff(physioCase: PhysioCase) {
	return physioTariffType(physioCase.law);
}

/**
 * Everything the check, the generalInvoice XML and the Rückforderungsbeleg read about one invoice, loaded by the
 * API (from the database) or the web app (from the synced tables) in the same shape.
 */
export type PhysioBillingData = {
	invoice: Pick<
		Invoice,
		'id' | 'number' | 'issueDate' | 'dueDate' | 'lines' | 'payments' | 'serviceFrom' | 'serviceTo'
	> & {
		physioCase: PhysioCase;
	};
	practice: { name: string; address: Address; iban: string; qrIban: string; paymentTermDays: number };
	settings: { canton: string | null; gln: string; zsr: string };
	providers: { userId: UserId; firstName: string; lastName: string; gln: string; zsr: string }[];
	patient: {
		firstName: string;
		lastName: string;
		salutation: string;
		birthday: CalendarDate | null;
		address: Address;
		ahvNumber: string;
		insuranceNumber: string;
	};
	insurer: { name: string; address: Address } | null;
	prescription: Prescription | null;
	sessionsBefore: number;
};

export function physioCheckInput(data: PhysioBillingData): PhysioCheckInput {
	return {
		physioCase: data.invoice.physioCase,
		biller: {
			gln: data.settings.gln,
			zsr: data.settings.zsr,
			providers: new Map(data.providers.map((provider) => [provider.userId, { gln: provider.gln, zsr: provider.zsr }])),
		},
		patient: {
			ahvNumber: data.patient.ahvNumber,
			insuranceNumber: data.patient.insuranceNumber,
			birthday: data.patient.birthday,
		},
		prescription: data.prescription,
		sessionsBefore: data.sessionsBefore,
		lines: data.invoice.lines,
	};
}

/** The therapist of the invoice: who gave the first tariff line. */
export function mainProvider(data: PhysioBillingData) {
	const id = data.invoice.lines.find((line) => line.code && line.providerId)?.providerId;
	return data.providers.find((provider) => provider.userId === id) ?? null;
}
