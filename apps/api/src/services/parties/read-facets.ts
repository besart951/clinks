import type { Tx } from '@clinks/db/scope';
import type { FacetId, PartyId, UserId } from '@clinks/domain/ids';
import type {
	ClientFacet,
	EmployeeFacet,
	FinanceFacet,
	PartyFacets,
	PatientFacet,
	ReferrerFacet,
} from '@clinks/domain/party-facets';
import { tenantMeta } from '../row-meta.ts';
import { facetTables } from './facets.ts';

export async function loadFacets(tx: Tx, visibleIds: string[]) {
	const [clientFacets, patientFacets, employeeFacets, financeFacets, referrerFacets] = await Promise.all([
		tx.selectFrom(facetTables.client).selectAll().where('partyId', 'in', visibleIds).execute(),
		tx.selectFrom(facetTables.patient).selectAll().where('partyId', 'in', visibleIds).execute(),
		tx.selectFrom(facetTables.employee).selectAll().where('partyId', 'in', visibleIds).execute(),
		tx.selectFrom(facetTables.finance).selectAll().where('partyId', 'in', visibleIds).execute(),
		tx.selectFrom(facetTables.referrer).selectAll().where('partyId', 'in', visibleIds).execute(),
	]);
	const clientByParty = new Map(clientFacets.map((row) => [row.partyId, row]));
	const patientByParty = new Map(patientFacets.map((row) => [row.partyId, row]));
	const employeeByParty = new Map(employeeFacets.map((row) => [row.partyId, row]));
	const financeByParty = new Map(financeFacets.map((row) => [row.partyId, row]));
	const referrerByParty = new Map(referrerFacets.map((row) => [row.partyId, row]));

	return (id: PartyId): PartyFacets => {
		const facets: PartyFacets = {};
		const client = clientByParty.get(id);
		if (client) {
			facets.client = {
				...tenantMeta<FacetId>(client),
				partyId: id,
				status: client.status,
				ahvNumber: client.ahvNumber,
				insuranceNumber: client.insuranceNumber,
				billingMode: client.billingMode,
				careLevel: client.careLevel,
				klvNote: client.klvNote,
				region: client.region,
			} satisfies ClientFacet;
		}
		const patient = patientByParty.get(id);
		if (patient) {
			facets.patient = {
				...tenantMeta<FacetId>(patient),
				partyId: id,
				ahvNumber: patient.ahvNumber,
				insuranceNumber: patient.insuranceNumber,
				billingMode: patient.billingMode,
				referralNote: patient.referralNote,
			} satisfies PatientFacet;
		}
		const employee = employeeByParty.get(id);
		if (employee) {
			facets.employee = {
				...tenantMeta<FacetId>(employee),
				partyId: id,
				userId: employee.userId as UserId | null,
				employeeNumber: employee.employeeNumber,
				jobTitle: employee.jobTitle,
				department: employee.department,
				weeklyTargetMinutes: employee.weeklyTargetMinutes,
				active: employee.active,
				gln: employee.gln,
				zsr: employee.zsr,
			} satisfies EmployeeFacet;
		}
		const finance = financeByParty.get(id);
		if (finance) {
			facets.finance = {
				...tenantMeta<FacetId>(finance),
				partyId: id,
				debtorNumber: finance.debtorNumber,
				creditorNumber: finance.creditorNumber,
				iban: finance.iban,
				paymentTermDays: finance.paymentTermDays,
				vatNumber: finance.vatNumber,
				billingMode: finance.billingMode,
			} satisfies FinanceFacet;
		}
		const referrer = referrerByParty.get(id);
		if (referrer) {
			facets.referrer = {
				...tenantMeta<FacetId>(referrer),
				partyId: id,
				glnNumber: referrer.glnNumber,
				zsrNumber: referrer.zsrNumber,
				specialty: referrer.specialty,
				institution: referrer.institution,
			} satisfies ReferrerFacet;
		}

		return facets;
	};
}
