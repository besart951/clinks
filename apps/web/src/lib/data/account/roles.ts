import type { RoleId } from '@clinks/domain/ids';
import type { RoleOperations, TeamOperations } from '../account.ts';
import { type RoleInput } from '../account.ts';
import type { AccountConnection } from './connection.ts';

type Dependencies = Pick<AccountConnection, 'db' | 'client' | 'refreshAccount'> & Pick<TeamOperations, 'members'>;
export function remoteRoles({ db, client, refreshAccount, members }: Dependencies): RoleOperations {
	async function refreshedRole(id: RoleId) {
		const role = (await members()).roles.find((role) => role.id === id)!;
		await refreshAccount();
		db.touch('roles');
		return role;
	}
	return {
		async saveRole(input: RoleInput) {
			const { id } = await client.request<{ id: RoleId }>('POST', '/tenant/roles', input);

			return refreshedRole(id);
		},
		async resetRole(id: RoleId) {
			await client.request('POST', `/tenant/roles/${id}/reset`);

			return refreshedRole(id);
		},
		async deleteRole(id: RoleId) {
			await client.request('DELETE', '/tenant/roles/' + id);
			await refreshAccount();
			db.touch('roles');
		},
	};
}
