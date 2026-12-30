import { type PartyId, type TenantId } from '@clinks/domain/ids';
import { canSetFacet, facetKeys } from '@clinks/domain/party-facets';
import { reboundEmploymentEntries } from '@clinks/domain/party-merge';
import { canSetPartyRole } from '@clinks/domain/party-roles';
import { ApiError } from '../../data/api-error.ts';
import { partyAccess } from '../../data/collections/party-access.ts';
import type { TableEditor } from '../../data/database.ts';
import { type TableName } from '../../data/database.ts';
import { type RequestContext } from '../../data/repository.ts';
import { mockError } from '../repository.ts';
import type { DemoRules } from '../rules.ts';
import { mayMoveContracts, type DemoContractArchive } from './archive.ts';
/** The tables holding the parts of a party, which leave with it. */
export const partyPartTables = [
	'partyPeople',
	'partyOrganizations',
	'partyEmployments',
	'partyContactPoints',
	'partyAddresses',
	'partyRoles',
	'clientFacets',
	'patientFacets',
	'employeeFacets',
	'financeFacets',
	'referrerFacets',
	'partyLinks',
] as const satisfies readonly TableName[];

/** Mirrors the employment FK and primary collision handling when a demo organisation or job is removed. */
export function detachJobEntries(db: TableEditor, tenantId: TenantId, jobs: ReadonlyMap<string, null>) {
	if (!jobs.size) return;
	for (const table of ['partyContactPoints', 'partyAddresses'] as const) {
		const entries = db.table(table).filter((row) => row.tenantId === tenantId);
		const updates = reboundEmploymentEntries(entries, jobs);
		for (const row of entries) {
			const update = updates.get(row.id);
			if (update) Object.assign(row, update, { revision: row.revision + 1, updatedAt: new Date().toISOString() });
		}
	}
}

function removePartyParts(db: TableEditor, tenantId: TenantId, partyId: PartyId) {
	const jobs = db
		.table('partyEmployments')
		.filter((row) => row.tenantId === tenantId && row.organizationPartyId === partyId);
	detachJobEntries(db, tenantId, new Map(jobs.map((row) => [row.id, null])));
	const owned = (row: { tenantId: TenantId; partyId: PartyId }) => row.tenantId === tenantId && row.partyId === partyId;
	for (const table of partyPartTables) {
		if (table === 'partyEmployments')
			db.replace(
				table,
				db
					.table(table)
					.filter(
						(row) =>
							row.tenantId !== tenantId || (row.personPartyId !== partyId && row.organizationPartyId !== partyId),
					),
			);
		else if (table === 'partyLinks')
			db.replace(
				table,
				db
					.table(table)
					.filter((row) => row.tenantId !== tenantId || (row.partyId !== partyId && row.linkedPartyId !== partyId)),
			);
		else
			db.replace(
				table,
				db.table(table).filter((row) => !owned(row)),
			);
	}
}

export function partyRemoval(
	db: TableEditor,
	context: RequestContext,
	archive: Pick<DemoContractArchive, 'scopesForParty'> | null,
) {
	const { roleCheck } = partyAccess(context);
	return {
		removeTouches: partyPartTables,
		keeps: (row) => {
			// Its roles, facets and role-bound relationships leave with a party: only for who may set all of them.
			const settable =
				db
					.table('partyRoles')
					.every(
						(entry) =>
							entry.tenantId !== row.tenantId || entry.partyId !== row.id || canSetPartyRole(entry.role, roleCheck),
					) &&
				facetKeys.every(
					(facet) =>
						canSetFacet(facet, roleCheck) ||
						!db.table(`${facet}Facets`).some((entry) => entry.tenantId === row.tenantId && entry.partyId === row.id),
				) &&
				db
					.table('partyLinks')
					.every(
						(link) =>
							link.tenantId !== row.tenantId ||
							(link.partyId !== row.id && link.linkedPartyId !== row.id) ||
							link.role === null ||
							canSetPartyRole(link.role, roleCheck),
					);
			if (!settable) return new ApiError('forbidden', context.localize('error.forbidden'));
			const scopes = archive?.scopesForParty(row.tenantId, row.id) ?? [];
			if (scopes.length) {
				if (!mayMoveContracts(scopes, context)) return mockError(context, 'forbidden', 'error.forbidden');
				const code = 'error.ws.patient_contracts_retained';
				return new ApiError('conflict', context.localize(code), {}, code);
			}
			// Invoices and clinical records keep their party (the real database restricts the removal).
			const needed = (['invoices', 'prescriptions', 'notes', 'visitNeeds'] as const).some((table) =>
				db.table(table).some((record) => record.tenantId === row.tenantId && record.partyId === row.id),
			);
			return needed ? new ApiError('conflict', context.localize('error.ws.party_in_use')) : null;
		},
		// Like the foreign keys of the real database: a removed party takes everything that belongs to it along.
		after: (before, after) => {
			if (before && !after) removePartyParts(db, before.tenantId, before.id);
		},
	} satisfies DemoRules<'parties'>;
}
