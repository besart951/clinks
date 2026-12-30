import type { TableReader } from '../../data/database.ts';
import { roleGrants } from '@clinks/domain/permissions';
import type { MediaScope } from '@clinks/domain/media';
import { roleFor } from '../../data/account.ts';
import { activePatient } from './patient-identity.ts';

export function activeRecipient(db: TableReader, tenantId: string, scope: MediaScope, id: string) {
	if (scope === 'physio') return activePatient(db, tenantId, id);
	const membership = db
		.table('memberships')
		.find((m) => m.tenantId === tenantId && m.userId === id && m.status === 'active');
	return !!membership && roleGrants(roleFor(db, membership.userId, membership.tenantId), 'spitex.own.read');
}
