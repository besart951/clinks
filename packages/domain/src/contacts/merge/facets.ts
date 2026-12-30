import type {
	ClientFacet,
	EmployeeFacet,
	FinanceFacet,
	PartyFacets,
	PatientFacet,
	ReferrerFacet,
} from '../party-facets.ts';
import { type Party } from '../party.ts';
import { mergeNotes, pickText } from './fields.ts';

function mergeClientFacet(
	keep: ClientFacet | undefined,
	merge: ClientFacet | undefined,
	partyId: Party['id'],
): ClientFacet | undefined {
	if (!keep) return merge ? { ...merge, partyId } : undefined;
	if (!merge) return keep;
	return {
		...keep,
		ahvNumber: pickText(keep.ahvNumber, merge.ahvNumber),
		insuranceNumber: pickText(keep.insuranceNumber, merge.insuranceNumber),
		billingMode: keep.billingMode ?? merge.billingMode,
		careLevel: pickText(keep.careLevel, merge.careLevel),
		klvNote: mergeNotes(keep.klvNote, merge.klvNote),
		region: pickText(keep.region, merge.region),
	};
}

function mergePatientFacet(
	keep: PatientFacet | undefined,
	merge: PatientFacet | undefined,
	partyId: Party['id'],
): PatientFacet | undefined {
	if (!keep) return merge ? { ...merge, partyId } : undefined;
	if (!merge) return keep;
	return {
		...keep,
		ahvNumber: pickText(keep.ahvNumber, merge.ahvNumber),
		insuranceNumber: pickText(keep.insuranceNumber, merge.insuranceNumber),
		billingMode: keep.billingMode ?? merge.billingMode,
		referralNote: mergeNotes(keep.referralNote, merge.referralNote),
	};
}

function mergeEmployeeFacet(
	keep: EmployeeFacet | undefined,
	merge: EmployeeFacet | undefined,
	partyId: Party['id'],
): EmployeeFacet | undefined {
	if (!keep) return merge ? { ...merge, partyId } : undefined;
	if (!merge) return keep;
	return {
		...keep,
		userId: keep.userId ?? merge.userId,
		employeeNumber: pickText(keep.employeeNumber, merge.employeeNumber),
		jobTitle: pickText(keep.jobTitle, merge.jobTitle),
		department: pickText(keep.department, merge.department),
		weeklyTargetMinutes: keep.weeklyTargetMinutes ?? merge.weeklyTargetMinutes,
		active: keep.active || merge.active,
		gln: pickText(keep.gln ?? '', merge.gln ?? ''),
		zsr: pickText(keep.zsr ?? '', merge.zsr ?? ''),
	};
}

function mergeFinanceFacet(
	keep: FinanceFacet | undefined,
	merge: FinanceFacet | undefined,
	partyId: Party['id'],
): FinanceFacet | undefined {
	if (!keep) return merge ? { ...merge, partyId } : undefined;
	if (!merge) return keep;
	return {
		...keep,
		debtorNumber: pickText(keep.debtorNumber, merge.debtorNumber),
		creditorNumber: pickText(keep.creditorNumber, merge.creditorNumber),
		iban: pickText(keep.iban, merge.iban),
		paymentTermDays: keep.paymentTermDays ?? merge.paymentTermDays,
		vatNumber: pickText(keep.vatNumber, merge.vatNumber),
		billingMode: keep.billingMode ?? merge.billingMode,
	};
}

function mergeReferrerFacet(
	keep: ReferrerFacet | undefined,
	merge: ReferrerFacet | undefined,
	partyId: Party['id'],
): ReferrerFacet | undefined {
	if (!keep) return merge ? { ...merge, partyId } : undefined;
	if (!merge) return keep;
	return {
		...keep,
		glnNumber: pickText(keep.glnNumber, merge.glnNumber),
		zsrNumber: pickText(keep.zsrNumber, merge.zsrNumber),
		specialty: pickText(keep.specialty, merge.specialty),
		institution: pickText(keep.institution, merge.institution),
	};
}

export function mergeFacets(keep: PartyFacets, merge: PartyFacets, keepPartyId: Party['id']): PartyFacets {
	return {
		client: mergeClientFacet(keep.client, merge.client, keepPartyId),
		patient: mergePatientFacet(keep.patient, merge.patient, keepPartyId),
		employee: mergeEmployeeFacet(keep.employee, merge.employee, keepPartyId),
		finance: mergeFinanceFacet(keep.finance, merge.finance, keepPartyId),
		referrer: mergeReferrerFacet(keep.referrer, merge.referrer, keepPartyId),
	};
}
