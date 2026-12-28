import { emptyAddress } from '@clinks/domain/address';
import type { UserId } from '@clinks/domain/ids';
import { toContactable, type PartyAggregate } from '@clinks/domain/party-contactable';
import type { EmployeeFacet } from '@clinks/domain/party-facets';
import { sessionCount, type PhysioBillingData } from '@clinks/domain/physio-billing';
import type { PhysioTariffSettings } from '@clinks/domain/physio-tariff';
import type { Invoice } from '@clinks/domain/invoices';
import type { Prescription } from '@clinks/domain/physio';
import type { Tenant } from '@clinks/domain/tenancy';

/** A therapist's name as the people directory has it, split into given and family name at the last space. */
export function splitName(name: string): { firstName: string; lastName: string } {
	const trimmed = name.trim();
	const at = trimmed.lastIndexOf(' ');
	return at < 0
		? { firstName: '', lastName: trimmed }
		: { firstName: trimmed.slice(0, at), lastName: trimmed.slice(at + 1) };
}

export type PhysioBillingSources = {
	invoice: Pick<
		Invoice,
		| 'id'
		| 'partyId'
		| 'number'
		| 'issueDate'
		| 'dueDate'
		| 'lines'
		| 'payments'
		| 'serviceFrom'
		| 'serviceTo'
		| 'physioCase'
	>;
	tenant: Pick<Tenant, 'name' | 'address' | 'iban' | 'qrIban' | 'invoiceSettings'>;
	settings: PhysioTariffSettings | undefined;
	employees: readonly EmployeeFacet[];
	people: readonly { id: UserId; name: string }[];
	patient: PartyAggregate | null;
	insurer: PartyAggregate | null;
	prescription: Prescription | null;
	/** Other invoices of the patient, to count the sessions already billed on the prescription. */
	invoices: readonly Invoice[];
};

/**
 * The billing data of a physio invoice from the synced tables, in the shape the API loads it in
 * (apps/api physio-billing.ts), so the check, the XML and the slip read the same in the app and on the server.
 */
export function physioBillingFrom(sources: PhysioBillingSources): PhysioBillingData | null {
	const { invoice, tenant, settings, patient } = sources;
	if (!invoice.physioCase) return null;
	const person = patient?.identity.kind === 'person' ? patient.identity.person : null;
	const prescriptionId = invoice.physioCase.prescriptionId;
	return {
		invoice: { ...invoice, physioCase: invoice.physioCase },
		practice: {
			name: tenant.name,
			address: tenant.address,
			iban: tenant.iban,
			qrIban: tenant.qrIban,
			paymentTermDays: tenant.invoiceSettings.paymentTermDays,
		},
		settings: { canton: settings?.canton ?? null, gln: settings?.gln ?? '', zsr: settings?.zsr ?? '' },
		providers: sources.employees.flatMap((facet) => {
			const user = facet.userId && sources.people.find((entry) => entry.id === facet.userId);
			return user ? [{ userId: user.id, ...splitName(user.name), gln: facet.gln ?? '', zsr: facet.zsr ?? '' }] : [];
		}),
		patient: {
			firstName: person?.firstName ?? patient?.party.displayName ?? '',
			lastName: person?.lastName ?? '',
			salutation: person?.salutation ?? '',
			birthday: person?.birthday ?? null,
			address: patient ? (toContactable(patient, 'billing').address ?? emptyAddress()) : emptyAddress(),
			ahvNumber: patient?.facets.patient?.ahvNumber ?? '',
			insuranceNumber: patient?.facets.patient?.insuranceNumber ?? '',
		},
		insurer: sources.insurer
			? {
					name: sources.insurer.party.displayName,
					address: toContactable(sources.insurer, 'billing').address ?? emptyAddress(),
				}
			: null,
		prescription:
			sources.prescription?.partyId === invoice.partyId && sources.prescription.id === prescriptionId
				? sources.prescription
				: null,
		sessionsBefore: prescriptionId
			? sources.invoices
					.filter(
						(other) =>
							other.id !== invoice.id &&
							other.partyId === invoice.partyId &&
							other.kind === 'invoice' &&
							other.status !== 'draft' &&
							other.status !== 'cancelled' &&
							other.physioCase?.prescriptionId === prescriptionId,
					)
					.reduce((total, other) => total + sessionCount(other.lines), 0)
			: 0,
	};
}
