import type { MergePartiesResponse } from '@clinks/contracts/parties';
import type { LabelGroup } from '@clinks/domain/contact-labels';
import { type LabelId, type PartyId } from '@clinks/domain/ids';
import { canSetFacet, facetKeys } from '@clinks/domain/party-facets';
import { planPartyMerge } from '@clinks/domain/party-merge';
import { canSetPartyRole } from '@clinks/domain/party-roles';
import { partyAccess } from '../../data/collections/party-access.ts';
import type { TableTransaction } from '../../data/database.ts';
import { type TableName } from '../../data/database.ts';
import { buildPartyAggregateFromCache } from '../../data/parties/aggregate.ts';
import { appendAudit, type RequestContext } from '../../data/repository.ts';
import { allowedCaller, mockError } from '../repository.ts';
import { applyPartyMerge, partyReferences } from './apply.ts';
import { mayMoveContracts, type DemoContractArchive } from './archive.ts';
import { partyPartTables } from './removal.ts';

const changed: TableName[] = [
	'parties',
	...partyPartTables,
	...partyReferences,
	'documents',
	'comments',
	'newsletterConsents',
	'audit',
];
interface Dependencies {
	db: TableTransaction;
	context: RequestContext;
	archive: DemoContractArchive | null;
}
function prepareMerge({ db, context, archive }: Dependencies, keepId: PartyId, mergeId: PartyId) {
	const { tenantId, actorId } = allowedCaller(context, 'contacts.write');
	if (keepId === mergeId) throw mockError(context, 'validation', 'error.validation');
	const keep = buildPartyAggregateFromCache(db, tenantId, keepId);
	const merge = buildPartyAggregateFromCache(db, tenantId, mergeId);
	if (!keep || !merge) throw mockError(context, 'not_found', 'error.ws.not_found');

	const { roleCheck } = partyAccess(context);
	if (!mayMoveContracts(archive?.scopesForParty(tenantId, mergeId) ?? [], context))
		throw mockError(context, 'forbidden', 'error.forbidden');
	for (const entry of merge.roles) {
		if (!canSetPartyRole(entry.role, roleCheck)) throw mockError(context, 'forbidden', 'error.forbidden');
	}
	for (const key of facetKeys) {
		if (merge.facets[key] && !canSetFacet(key, roleCheck)) {
			throw mockError(context, 'forbidden', 'error.forbidden');
		}
	}

	const links = db
		.table('partyLinks')
		.filter(
			(row) =>
				row.tenantId === tenantId &&
				(row.partyId === keepId ||
					row.partyId === mergeId ||
					row.linkedPartyId === keepId ||
					row.linkedPartyId === mergeId),
		);
	const groupMap = new Map<LabelId | string, Pick<LabelGroup, 'id' | 'multiple'>>(
		db
			.table('labelGroups')
			.filter((group) => group.tenantId === tenantId)
			.map((group) => [group.id, { id: group.id, multiple: group.multiple }]),
	);
	const labelGroupByLabel = new Map(
		db
			.table('labels')
			.filter((label) => label.tenantId === tenantId)
			.map((label) => [label.id, groupMap.get(label.groupId)]),
	);
	const plan = planPartyMerge(keep, merge, links, { groupOf: (id) => labelGroupByLabel.get(id) });

	if (!plan.ok) {
		if (plan.reason === 'different_employees') throw mockError(context, 'conflict', 'error.conflict');
		throw mockError(context, 'validation', 'error.validation');
	}
	return { plan, tenantId, actorId };
}

/** Mock implementation matching `POST /parties/merge`. */

export function mergeDemoParties(deps: Dependencies, keepId: PartyId, mergeId: PartyId): Promise<MergePartiesResponse> {
	const { db, context, archive } = deps;
	const mergeRecords = () => {
		const { plan, tenantId, actorId } = prepareMerge(deps, keepId, mergeId);
		applyPartyMerge(db, plan, mergeId, new Date().toISOString());
		appendAudit(db, {
			tenantId,
			actorId,
			action: 'party.merged',
			mergedId: mergeId,
			target: { kind: 'party', id: keepId, label: plan.party.displayName },
		});
		return { partyId: keepId, mergedId: mergeId };
	};
	return db.request(mergeRecords, changed, () => {
		const tenantId = context.tenantId();
		if (tenantId) archive?.mergePatient(tenantId, keepId, mergeId);
	});
}
