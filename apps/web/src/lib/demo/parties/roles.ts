import { canSetFacet } from '@clinks/domain/party-facets';
import { mockError } from '../repository.ts';
import type { ClientStatus } from '@clinks/domain/client-status';
import { canEditRoleStatus, canSetPartyRole } from '@clinks/domain/party-roles';
import type { TableEditor } from '../../data/database.ts';
import { type RequestContext } from '../../data/repository.ts';
import type { DemoRuleMap } from '../rules.ts';
import { partyAccess } from '../../data/collections/party-access.ts';

type StatusRow = { status: ClientStatus | null; revision: number; updatedAt: string };

function mirrorStatus(row: StatusRow, status: ClientStatus, at: string) {
	if (row.status === status) return;
	row.status = status;
	row.updatedAt = at;
	row.revision++;
}

export function roleRules(db: TableEditor, context: RequestContext) {
	const { roleCheck } = partyAccess(context);
	const partyName = ({ tenantId, partyId }: { tenantId: string; partyId: string }) =>
		db.table('parties').find((row) => row.id === partyId && row.tenantId === tenantId)?.displayName ?? '';

	return {
		party_roles: {
			label: partyName,
			allows: (row) => canSetPartyRole(row.role, roleCheck),
			check(before, _after, fields) {
				if (before && !canEditRoleStatus(before.role, fields, roleCheck))
					throw mockError(context, 'forbidden', 'error.forbidden');
			},
			touches: ['clientFacets'],
			after: (_before, after) => {
				if (after?.role !== 'client') return;
				const facet = db
					.table('clientFacets')
					.find((row) => row.tenantId === after.tenantId && row.partyId === after.partyId);
				if (!facet) return;
				if (after.status === null) mirrorStatus(after, facet.status, after.updatedAt);
				else mirrorStatus(facet, after.status, after.updatedAt);
			},
		},
		client_facets: {
			label: partyName,
			allows: () => canSetFacet('client', roleCheck),
			touches: ['partyRoles'],
			after: (_before, after) => {
				if (!after) return;
				const entry = db
					.table('partyRoles')
					.find((row) => row.tenantId === after.tenantId && row.partyId === after.partyId && row.role === 'client');
				if (entry) mirrorStatus(entry, after.status, after.updatedAt);
			},
		},
		patient_facets: {
			label: partyName,
			allows: () => canSetFacet('patient', roleCheck),
		},
		employee_facets: {
			label: partyName,
			allows: () => canSetFacet('employee', roleCheck),
		},
		finance_facets: {
			label: partyName,
			allows: () => canSetFacet('finance', roleCheck),
		},
		referrer_facets: {
			label: partyName,
			allows: () => canSetFacet('referrer', roleCheck),
		},
		party_links: {
			label: partyName,
			allows: (row) => row.role === null || canSetPartyRole(row.role, roleCheck),
		},
	} satisfies DemoRuleMap;
}
