import type { AccountOperations } from '../account.ts';
import type { AccountConnection } from './connection.ts';
import { remoteSecurity } from './security.ts';
import { remoteTeam } from './team.ts';
import { remoteRoles } from './roles.ts';
import { remoteProfile } from './profile.ts';
import { remoteTenants } from './tenants.ts';
import { remotePlatform } from './platform.ts';
import { remoteStorage } from './storage.ts';

export function remoteAccount(connection: AccountConnection): AccountOperations {
	const { client } = connection;
	const team = remoteTeam(connection);
	return {
		...team,
		...remoteRoles({ ...connection, members: team.members }),
		...remoteSecurity(connection),
		...remoteProfile(connection),
		...remoteTenants(connection, team.members),
		...remoteStorage(client),
		platform: remotePlatform(connection),
		billing: {
			kind: 'hosted',
			link: (selection) =>
				client.request<{ url: string }>('POST', selection ? '/billing/checkout' : '/billing/portal', selection),
		},
	};
}
