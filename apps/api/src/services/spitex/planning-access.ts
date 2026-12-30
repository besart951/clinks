import { inScope, type Tx } from '@clinks/db/scope';
import { roleGrants } from '@clinks/domain/permissions';
import { forbidden } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import type { Services } from '../context.ts';
import { activeRole, type ActiveRole, type MemberScope } from '../permissions.ts';
import { planningChecks, type PlanningPermission } from '@clinks/domain/spitex-capacity';
import { planningFailure } from './plan-conflict.ts';

/** Role and team mutations take an exclusive tenant lock. Check the live role after obtaining our shared lock. */
export async function withPlanAccess<T>(
	services: Pick<Services, 'db'>,
	claims: AccessClaims,
	permission: PlanningPermission,
	run: (tx: Tx, scope: MemberScope, zone: string, role: ActiveRole) => Promise<T>,
) {
	const tenantId = claims.tenant_id,
		userId = claims.sub;
	if (!tenantId) throw forbidden();
	return inScope(services.db, { tenantId, userId }, async (tx) => {
		const tenant = await tx
			.selectFrom('tenants')
			.select(['timeZone', 'enabledModules'])
			.where('id', '=', tenantId)
			.forShare()
			.executeTakeFirst();
		const role = await activeRole(tx, tenantId, userId);

		if (!tenant?.enabledModules.includes('spitex') || !role || !planningChecks[permission]((p) => roleGrants(role, p)))
			throw forbidden();
		return run(tx, { tenantId, userId }, tenant.timeZone, role);
	}).catch(planningFailure);
}
