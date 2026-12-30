import type { DeviceSessionDto } from '@clinks/contracts/account/security';
import type { SessionId } from '@clinks/domain/ids';
import type { SecurityOperations } from '../account.ts';
import { type TwoFactorChange } from '../account.ts';
import type { AccountConnection } from './connection.ts';
import { stamps } from './connection.ts';

type Dependencies = Pick<AccountConnection, 'db' | 'caller' | 'client'>;
export function remoteSecurity({ db, caller, client }: Dependencies): SecurityOperations {
	return {
		changePassword(currentPassword: string, newPassword: string) {
			return client.request<void>('POST', '/me/password', { currentPassword, newPassword });
		},
		startTwoFactor() {
			return client.request<{ secret: string }>('POST', '/me/two-factor/setup');
		},

		async setTwoFactor({ enabled, code, password }: TwoFactorChange) {
			const userId = caller.userId();
			let recoveryCodes: string[] = [];
			if (enabled) {
				const response = await client.request<{ recoveryCodes: string[] }>('POST', '/me/two-factor/enable', {
					code,
				});
				recoveryCodes = response.recoveryCodes;
			} else {
				await client.request('POST', '/me/two-factor/disable', { code, password });
			}
			// The server just confirmed this setting. Refreshing it with another network request could lose the one-time codes.
			const user = db.table('users').find((row) => row.id === userId);
			if (user && caller.userId() === userId) db.merge({ users: [{ ...user, twoFactorEnabled: enabled }] });
			return recoveryCodes;
		},

		async sessions() {
			const list = await client.request<DeviceSessionDto[]>('GET', '/me/sessions');
			return list
				.toSorted((a, b) => Number(b.current) - Number(a.current))
				.map((row) => ({
					...stamps(),
					...row,
					id: row.id as SessionId,
					userId: caller.userId()!,
					location: row.ip ?? '',
				}));
		},
		async revokeSession(id: SessionId) {
			await client.request('DELETE', '/me/sessions/' + id);
			db.touch('sessions');
		},
	};
}
