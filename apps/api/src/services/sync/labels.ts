import { campaignLabelProblem } from '@clinks/domain/audience-labels';
import type { Fields } from './rows.ts';
import type { SyncWriteRequest } from '@clinks/contracts/sync';
import type { Tx } from '@clinks/db/scope';
import { canSeePartyRole, isPartyRole, type RoleCheck } from '@clinks/domain/party-roles';
import { checkContactLabels, labelErrors } from '@clinks/domain/contact-labels';
import type { LabelId } from '@clinks/domain/ids';
import { labelOptions } from '../parties/label-options.ts';
import { z } from 'zod';
import { ApiError, forbidden } from '../../errors.ts';

/**
 * Label groups and options bound to a role are only managed by someone who sees that role. Checking this before
 * Postgres RLS avoids turning a forbidden write into a 500 error.
 */
export async function labelCatalogWrite(
	tx: Tx,
	table: 'contact_label_groups' | 'contact_labels',
	op: SyncWriteRequest['ops'][number],
	check: RoleCheck,
	existing: Fields | undefined,
) {
	if (existing?.role && (!isPartyRole(existing.role) || !canSeePartyRole(existing.role, check))) throw forbidden();
	if (table === 'contact_label_groups') {
		if (op.op !== 'DELETE' && op.data && 'role' in op.data && op.data.role !== null && op.data.role !== undefined) {
			if (!isPartyRole(op.data.role)) throw new ApiError(400, 'error.validation', { role: 'error.validation' });
			if (!canSeePartyRole(op.data.role, check)) throw forbidden();
		}
		return;
	}
	const groupId = typeof op.data?.group_id === 'string' ? op.data.group_id : existing?.groupId;
	if (op.op !== 'DELETE' && typeof groupId === 'string' && z.uuid().safeParse(groupId).success) {
		const group = await tx
			.selectFrom('contact_label_groups')
			.select('role')
			.where('id', '=', groupId)
			.executeTakeFirst();
		if (group?.role && !canSeePartyRole(group.role, check)) throw forbidden();
	}
}

/**
 * A party's labels come from the catalog the caller sees (RLS): new ids must be options they see, not archived,
 * one per single-choice group and only for parties with the group's role. Ids the party had stay, also those of
 * groups the caller cannot see.
 */
export async function checkLabels(tx: Tx, partyId: string, before: readonly LabelId[], next: readonly LabelId[]) {
	const ids = [...new Set(next)];
	if (ids.some((id) => !z.uuid().safeParse(id).success)) throw new ApiError(400, 'error.validation');
	if (!ids.length) return;
	const options = await labelOptions(tx, ids);
	const roles = await tx.selectFrom('party_roles').select('role').where('partyId', '=', partyId).execute();
	const problem = checkContactLabels({ before, next: ids, options, roles: roles.map((r) => r.role) });
	if (problem) throw new ApiError(400, 'error.validation', { labels: labelErrors[problem] });
}

export async function checkCampaignLabels(tx: Tx, before: readonly LabelId[], next: readonly LabelId[]) {
	const ids = [...new Set(next)];
	if (ids.some((id) => !z.uuid().safeParse(id).success)) throw new ApiError(400, 'error.validation');
	const problem = campaignLabelProblem(ids, await labelOptions(tx, ids), before);
	if (problem) throw new ApiError(400, 'error.validation', { audienceLabels: labelErrors[problem] });
}
