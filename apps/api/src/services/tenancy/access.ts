import { inScope, type Tx } from '@clinks/db/scope';
import { roleGrants } from '@clinks/domain/permissions';
import { forbidden } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import type { Services } from '../context.ts';
import { activeRole, type ActiveRole } from '../permissions.ts';

type Access = 'readTeam' | 'team.manage' | 'roles.manage' | 'settings.manage';

// Membership and invitation decisions must see module and role changes that
// committed while they waited. Always lock the tenant before any invitation.
export async function lockSettings(tx: Tx, tenantId: string) {
	await tx.selectFrom('tenants').select('id').where('id', '=', tenantId).forUpdate().executeTakeFirstOrThrow();
}

export async function withSettingsAccess<T>(
	db: Services['db'],
	claims: AccessClaims,
	permission: Access,
	work: (tx: Tx, tenantId: string, actor: ActiveRole) => Promise<T>,
) {
	const tenantId = claims.tenant_id;
	if (!tenantId) throw forbidden();
	return inScope(db, { tenantId, userId: claims.sub }, async (tx) => {
		// Team reads accept either management right. Only mutations serialize on the tenant.
		if (permission !== 'readTeam') await lockSettings(tx, tenantId);
		const role = await activeRole(tx, tenantId, claims.sub);
		if (!role) throw forbidden();
		if (
			permission !== 'readTeam'
				? !roleGrants(role, permission)
				: !roleGrants(role, 'team.manage') && !roleGrants(role, 'roles.manage')
		)
			throw forbidden();
		return work(tx, tenantId, role);
	});
}
