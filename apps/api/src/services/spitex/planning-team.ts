import { asTenantSystem, type Tx } from '@clinks/db/scope';
import { type PlanningScope } from '../permissions.ts';
import { dutyMembers } from '@clinks/domain/spitex-duty-week';

/** Only real, currently entitled team members can take a visit. An operator account is never a substitute. */
export async function eligibleTeam(tx: Tx, tenantId: string) {
	const rows = await tx
		.selectFrom('memberships')
		.innerJoin('syncAccess', 'syncAccess.id', 'memberships.id')
		.select(['memberships.userId', 'syncAccess.readPermissions'])
		.where('memberships.tenantId', '=', tenantId)
		.where('memberships.platformAccess', '=', false)
		.where('memberships.status', '=', 'active')
		.orderBy('memberships.userId')
		.execute();
	return rows
		.filter((r) => r.readPermissions.includes('spitex.read') || r.readPermissions.includes('spitex.own.read'))
		.map((r) => r.userId);
}

export async function capacityStaff(tx: Tx, scope: PlanningScope, ids: string[]) {
	if (!ids.length) return [];
	// A planning lead may have no access to personnel files. Only read the workload and active flag.
	const facets = await asTenantSystem(tx, scope, (tx) =>
		tx
			.selectFrom('employee_facets')
			.select(['userId', 'active', 'weeklyTargetMinutes'])
			.where('tenantId', '=', scope.tenantId)
			.where('userId', 'in', ids)
			.execute(),
	);
	return dutyMembers(ids, facets);
}
