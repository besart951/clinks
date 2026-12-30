import { roleGrants } from '@clinks/domain/permissions';
import type { TeamOperations, TenantOperations } from '../account.ts';
import { roleFor, type TenantChanges } from '../account.ts';
import { ApiError } from '../api-error.ts';
import type { AccountConnection } from './connection.ts';

export function remoteTenants(
	{ db, caller, client, refreshAccount }: AccountConnection,
	members: TeamOperations['members'],
): TenantOperations {
	return {
		async exportTenantData() {
			const tenantId = caller.tenantId();
			const role = roleFor(db, caller.userId(), tenantId);
			if (!tenantId || !roleGrants(role, 'settings.manage'))
				throw new ApiError('unauthorized', caller.localize('error.unauthorized'));
			const data: Record<string, unknown[]> = { tenant: db.table('tenants').filter((row) => row.id === tenantId) };
			// Mail data the synced tables do not hold: senders, consents, blocked addresses, the outbox log.
			Object.assign(data, await client.request<{ [table: string]: unknown[] }>('GET', '/mail/export'));
			if (!roleGrants(role, 'team.manage') && !roleGrants(role, 'roles.manage')) return data;
			const { members: team, roles, invitations } = await members();
			return { ...data, memberships: team.map(({ membership }) => membership), roles, invitations };
		},
		async updateTenant(changes: TenantChanges) {
			await client.request('POST', '/tenant/settings', changes);
			await refreshAccount();
			return db.table('tenants').find((t) => t.id === caller.tenantId())!;
		},
	};
}
