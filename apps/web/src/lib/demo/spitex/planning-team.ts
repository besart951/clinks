import type { TenantId } from '@clinks/domain/ids';
import { dutyMembers } from '@clinks/domain/spitex-duty-week';
import type { TableReader } from '../../data/database.ts';
import { activeMembers } from '../account/active-members.ts';

export function eligibleTeam(db: TableReader, tenantId: TenantId) {
	return activeMembers(db, tenantId, 'spitex.own.read').map((member) => member.userId);
}

export function capacityStaff(db: TableReader, tenantId: TenantId) {
	return dutyMembers(
		eligibleTeam(db, tenantId),
		db.table('employeeFacets').filter((f) => f.tenantId === tenantId),
	);
}
