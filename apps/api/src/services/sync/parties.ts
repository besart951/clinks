import { isClientStatus } from '@clinks/domain/client-status';
import type { SyncWriteRequest } from '@clinks/contracts/sync';
import type { Tx } from '@clinks/db/scope';
import { canEditRoleStatus, canSetPartyRole, isPartyRole, type RoleCheck } from '@clinks/domain/party-roles';
import { computePartyDisplayName } from '@clinks/domain/party';
import { isAddressContext } from '@clinks/domain/party-addresses';
import { isContactPointChannel, isContactPointContext } from '@clinks/domain/party-contact-points';
import type { SyncedTableName } from '@clinks/sync-schema/tables';
import { ApiError, forbidden } from '../../errors.ts';
import type { Fields } from './rows.ts';

export async function checkPartyKinds(tx: Tx, table: SyncedTableName, id: string, fields: Fields) {
	if ((table === 'party_people' || table === 'party_organizations') && fields.partyId !== id)
		throw new ApiError(400, 'error.validation', { partyId: 'error.validation' });
	async function profile(table: 'party_people' | 'party_organizations', field: string) {
		const row = await tx.selectFrom(table).select('id').where('partyId', '=', String(fields[field])).executeTakeFirst();
		if (!row) throw new ApiError(400, 'error.validation', { [field]: 'error.validation' });
	}
	if (table === 'party_employments') {
		await profile('party_people', 'personPartyId');
		await profile('party_organizations', 'organizationPartyId');
	} else if (table === 'party_links' && fields.kind === 'insurer') {
		await profile('party_organizations', 'linkedPartyId');
	}
}

/** Ensures at most one primary row exists in the target scope before persisting a primary. */
export async function demoteConflictingPrimaries(
	tx: Tx,
	table: SyncedTableName,
	id: string,
	merged: Fields,
	now: Date,
) {
	if (merged.isPrimary !== true) return;
	const { channel, context, employmentId } = merged;
	if (table === 'party_contact_points' && isContactPointChannel(channel) && isContactPointContext(context)) {
		await tx
			.updateTable('party_contact_points')
			.set((eb) => ({ isPrimary: false, revision: eb('revision', '+', 1), updatedAt: now }))
			.where('partyId', '=', String(merged.partyId))
			.where('channel', '=', channel)
			.where('context', '=', context)
			.where(
				'employmentId',
				typeof employmentId === 'string' ? '=' : 'is',
				typeof employmentId === 'string' ? employmentId : null,
			)
			.where('isPrimary', '=', true)
			.where('id', '!=', id)
			.execute();
	} else if (table === 'party_addresses' && isAddressContext(context)) {
		await tx
			.updateTable('party_addresses')
			.set((eb) => ({ isPrimary: false, revision: eb('revision', '+', 1), updatedAt: now }))
			.where('partyId', '=', String(merged.partyId))
			.where('context', '=', context)
			.where(
				'employmentId',
				typeof employmentId === 'string' ? '=' : 'is',
				typeof employmentId === 'string' ? employmentId : null,
			)
			.where('isPrimary', '=', true)
			.where('id', '!=', id)
			.execute();
	} else if (table === 'party_employments') {
		await tx
			.updateTable('party_employments')
			.set((eb) => ({ isPrimary: false, revision: eb('revision', '+', 1), updatedAt: now }))
			.where('personPartyId', '=', String(merged.personPartyId))
			.where('isPrimary', '=', true)
			.where('id', '!=', id)
			.execute();
	}
}

/** A party is listed, searched and addressed by the name of its profile: kept with every profile write. */
export async function syncDisplayName(tx: Tx, table: SyncedTableName, merged: Fields, now: Date) {
	const text = (value: unknown) => (typeof value === 'string' ? value : '');
	const displayName =
		table === 'party_people'
			? computePartyDisplayName({
					kind: 'person',
					person: { firstName: text(merged.firstName), lastName: text(merged.lastName) },
				})
			: table === 'party_organizations'
				? computePartyDisplayName({ kind: 'organization', organization: { name: text(merged.name) } })
				: '';
	if (!displayName) return;
	await tx
		.updateTable('parties')
		.set((eb) => ({ displayName, revision: eb('revision', '+', 1), updatedAt: now }))
		.where('id', '=', String(merged.partyId))
		.where('displayName', '!=', displayName)
		.execute();
}

/** Keeps `client_facets.status` and `party_roles.status` (where `role = 'client'`) aligned across writes. */
export async function syncClientStatus(tx: Tx, table: SyncedTableName, id: string, merged: Fields, now: Date) {
	const { status } = merged;
	const partyId = String(merged.partyId);
	if (table === 'client_facets' && isClientStatus(status)) {
		await tx
			.updateTable('party_roles')
			.set((eb) => ({ status, revision: eb('revision', '+', 1), updatedAt: now }))
			.where('partyId', '=', partyId)
			.where('role', '=', 'client')
			.where((eb) => eb('status', 'is distinct from', status))
			.execute();
	} else if (table === 'party_roles' && merged.role === 'client' && isClientStatus(status)) {
		await tx
			.updateTable('client_facets')
			.set((eb) => ({ status, revision: eb('revision', '+', 1), updatedAt: now }))
			.where('partyId', '=', partyId)
			.where('status', '!=', status)
			.execute();
	} else if (table === 'party_roles' && merged.role === 'client' && status === null) {
		// A role written without a status takes the one the client's record holds.
		const facet = await tx
			.selectFrom('client_facets')
			.select('status')
			.where('partyId', '=', partyId)
			.executeTakeFirst();
		if (facet)
			await tx
				.updateTable('party_roles')
				.set((eb) => ({ status: facet.status, revision: eb('revision', '+', 1), updatedAt: now }))
				.where('id', '=', id)
				.execute();
	}
}

/**
 * A party role is set (PUT) or removed (DELETE), never changed, and only by who holds the role's write right with
 * its module booked. Rows the caller may not see are not visible here either (RLS), so they cannot be removed.
 * Setting a role the party already has changes nothing, whichever device sent it first.
 */
export async function partyRoleWrite(
	tx: Tx,
	op: SyncWriteRequest['ops'][number],
	check: RoleCheck,
	existing: Fields | undefined,
) {
	// A role is added or removed; only a client's status changes in place (no-op if already deleted).
	if (op.op === 'PATCH') {
		if (!canEditRoleStatus(existing ? existing.role : 'client', Object.keys(op.data ?? {}), check)) throw forbidden();
		if (!existing) return 'skip';
		if (op.data?.status !== null && !isClientStatus(op.data?.status))
			throw new ApiError(400, 'error.validation', { status: 'error.validation' });
		return 'apply';
	}
	const role = op.op === 'DELETE' ? existing?.role : op.data?.role;
	if (role === undefined && op.op === 'DELETE') return 'apply';
	if (!isPartyRole(role)) throw new ApiError(400, 'error.validation', { role: 'error.validation' });
	if (!canSetPartyRole(role, check)) throw forbidden();
	if (op.op === 'PUT' && existing && existing.role !== role) throw forbidden();
	if (op.op === 'PUT' && typeof op.data?.party_id === 'string') {
		const same = await tx
			.selectFrom('party_roles')
			.select('id')
			.where('partyId', '=', op.data.party_id)
			.where('role', '=', role)
			.executeTakeFirst();
		if (same && same.id !== op.id) return 'skip';
	}
	return 'apply';
}

/**
 * A link made for a role (the GP of a Spitex client) is changed only by who may set that role; one without a role
 * needs only the contacts' write right, checked with the table. A link that is not visible counts as missing.
 */
export function partyLinkWrite(op: SyncWriteRequest['ops'][number], check: RoleCheck, existing: Fields | undefined) {
	if (existing?.role && (!isPartyRole(existing.role) || !canSetPartyRole(existing.role, check))) throw forbidden();
	if (op.op !== 'DELETE' && op.data && 'role' in op.data && op.data.role !== null && op.data.role !== undefined) {
		if (!isPartyRole(op.data.role)) throw new ApiError(400, 'error.validation', { role: 'error.validation' });
		if (!canSetPartyRole(op.data.role, check)) throw forbidden();
	}
}
