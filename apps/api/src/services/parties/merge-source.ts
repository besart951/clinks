import type { MergePartiesInput } from '@clinks/contracts/parties';
import { asTenantSystem, type Tx } from '@clinks/db/scope';
import type { LabelGroup } from '@clinks/domain/contact-labels';
import type { LabelId, PartyId, PartyLinkId } from '@clinks/domain/ids';
import { coreModules, type ModuleKey, type Permission } from '@clinks/domain/modules';
import type { PartyLink } from '@clinks/domain/party-links';
import type { RoleCheck } from '@clinks/domain/party-roles';
import { roleGrants } from '@clinks/domain/permissions';
import { ApiError, forbidden } from '../../errors.ts';
import type { MemberScope } from '../permissions.ts';
import { activeRole } from '../permissions.ts';
import { loadPartyAggregates } from './aggregate.ts';
import { assertMaySetRolesAndFacets } from './guard.ts';

async function lockForMerge(tx: Tx, actor: MemberScope, input: MergePartiesInput) {
	const { tenantId, userId } = actor;
	const role = await activeRole(tx, tenantId, userId);
	if (!role || !roleGrants(role, 'contacts.write')) throw forbidden();
	const tenant = await tx
		.selectFrom('tenants')
		.select(['enabledModules'])
		.where('id', '=', tenantId)
		.executeTakeFirstOrThrow();
	const modules = new Set<ModuleKey>([...coreModules, ...(tenant.enabledModules as ModuleKey[])]);
	const check: RoleCheck = {
		grants: (permission: Permission) => roleGrants(role, permission),
		booked: (module: ModuleKey) => modules.has(module),
	};

	// Serialize competing merges and keep new FK references from joining either party after the snapshot.
	// Newsletter consent uses these locks too, so the proof and active address agree.
	await tx
		.selectFrom('parties')
		.select('id')
		.where('id', 'in', [input.keepId, input.mergeId])
		.orderBy('id')
		.forUpdate()
		.execute();

	// Check every role/facet held by `mergeId` under tenant system scope so callers cannot destroy
	// health/finance facets they lack permission to see or edit.
	await assertMaySetRolesAndFacets(tx, actor, input.mergeId, check);
}

async function linksForMerge(tx: Tx, actor: MemberScope, input: MergePartiesInput) {
	// Every link, also those of a role the caller does not see (the GP of a Spitex client): like the
	// references below, they move to the party that stays instead of leaving with the merged one.
	const linkRows = await asTenantSystem(tx, actor, () =>
		tx
			.selectFrom('party_links')
			.selectAll()
			.where((eb) =>
				eb.or([
					eb('partyId', 'in', [input.keepId, input.mergeId]),
					eb('linkedPartyId', 'in', [input.keepId, input.mergeId]),
				]),
			)
			.execute(),
	);

	return linkRows.map((row): PartyLink => ({
		id: row.id as PartyLinkId,
		tenantId: row.tenantId as PartyLink['tenantId'],
		revision: row.revision,
		createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
		updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
		partyId: row.partyId as PartyId,
		linkedPartyId: row.linkedPartyId as PartyId,
		kind: row.kind,
		role: row.role,
		note: row.note,
	}));
}
async function labelGroups(tx: Tx, actor: MemberScope, labelIds: LabelId[]) {
	const labelRows = labelIds.length
		? await asTenantSystem(tx, actor, () =>
				tx
					.selectFrom('contact_labels')
					.innerJoin('contact_label_groups', 'contact_label_groups.id', 'contact_labels.groupId')
					.select(['contact_labels.id', 'contact_labels.groupId', 'contact_label_groups.multiple'])
					.where('contact_labels.id', 'in', labelIds)
					.execute(),
			)
		: [];
	return new Map(
		labelRows.map((row) => [row.id as LabelId, { id: row.groupId as LabelGroup['id'], multiple: row.multiple }]),
	);
}

export async function readMergeSource(tx: Tx, actor: MemberScope, input: MergePartiesInput) {
	await lockForMerge(tx, actor, input);
	const parties = await loadPartyAggregates(tx, [input.keepId, input.mergeId]);
	const keep = parties.get(input.keepId as PartyId);
	const merge = parties.get(input.mergeId as PartyId);
	if (!keep || !merge) throw new ApiError(404, 'error.ws.not_found');
	const links = await linksForMerge(tx, actor, input);
	const groups = await labelGroups(tx, actor, [...new Set([...keep.party.labels, ...merge.party.labels])]);
	return { keep, merge, links, groups };
}
