import { type Tx } from '@clinks/db/scope';
import { uuid } from '../../crypto.ts';
import { facetKeys, type FacetKey, type PartyFacets } from '@clinks/domain/party-facets';
import { facetTables } from './facets.ts';
import type { MergeWrite } from './merge-write.ts';

type FacetFields<K extends FacetKey> = Omit<
	Required<NonNullable<PartyFacets[K]>>,
	'id' | 'tenantId' | 'partyId' | 'revision' | 'createdAt' | 'updatedAt'
>;

const columns = {
	client: (f) => ({
		status: f.status,
		ahvNumber: f.ahvNumber,
		insuranceNumber: f.insuranceNumber,
		billingMode: f.billingMode,
		careLevel: f.careLevel,
		klvNote: f.klvNote,
		region: f.region,
	}),
	patient: (f) => ({
		ahvNumber: f.ahvNumber,
		insuranceNumber: f.insuranceNumber,
		billingMode: f.billingMode,
		referralNote: f.referralNote,
	}),
	employee: (f) => ({
		userId: f.userId,
		employeeNumber: f.employeeNumber,
		jobTitle: f.jobTitle,
		department: f.department,
		weeklyTargetMinutes: f.weeklyTargetMinutes,
		active: f.active,
		gln: f.gln ?? '',
		zsr: f.zsr ?? '',
	}),
	finance: (f) => ({
		debtorNumber: f.debtorNumber,
		creditorNumber: f.creditorNumber,
		iban: f.iban,
		paymentTermDays: f.paymentTermDays,
		vatNumber: f.vatNumber,
		billingMode: f.billingMode,
	}),
	referrer: (f) => ({
		glnNumber: f.glnNumber,
		zsrNumber: f.zsrNumber,
		specialty: f.specialty,
		institution: f.institution,
	}),
} satisfies { [K in FacetKey]: (f: NonNullable<PartyFacets[K]>) => FacetFields<K> };

export async function mergeFacets(tx: Tx, change: MergeWrite) {
	// Remove all previous owners before assigning a unique employee user ID to the surviving party.
	for (const facet of facetKeys) {
		await tx.deleteFrom(facetTables[facet]).where('partyId', '=', change.mergeId).execute();
	}
	const { facets } = change.plan;
	if (facets.client) await saveFacet(tx, change, 'client', columns.client(facets.client));
	if (facets.patient) await saveFacet(tx, change, 'patient', columns.patient(facets.patient));
	if (facets.employee) await saveFacet(tx, change, 'employee', columns.employee(facets.employee));
	if (facets.finance) await saveFacet(tx, change, 'finance', columns.finance(facets.finance));
	if (facets.referrer) await saveFacet(tx, change, 'referrer', columns.referrer(facets.referrer));
}

async function saveFacet<K extends FacetKey>(
	tx: Tx,
	{ keepId, tenantId, keepBefore, now }: MergeWrite,
	key: K,
	fields: FacetFields<NoInfer<K>>,
) {
	const table: (typeof facetTables)[FacetKey] = facetTables[key];
	if (keepBefore.facets[key]) {
		await tx
			.updateTable(table)
			.set((eb) => ({ ...fields, revision: eb('revision', '+', 1), updatedAt: now }))
			.where('partyId', '=', keepId)
			.execute();
	} else {
		await tx
			.insertInto(table)
			.values({ ...fields, id: uuid(), tenantId, partyId: keepId, createdAt: now, updatedAt: now })
			.execute();
	}
}
