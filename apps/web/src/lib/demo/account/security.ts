import { type SessionId, type UserId } from '@clinks/domain/ids';
import type { SecurityOperations } from '../../data/account.ts';
import { type TwoFactorChange } from '../../data/account.ts';
import { ApiError } from '../../data/api-error.ts';
import type { TableTransaction } from '../../data/database.ts';
import type { AccountAccess } from './access.ts';
import type { UserRows } from './users.ts';

type Dependencies = { db: TableTransaction } & Pick<AccountAccess, 'localize' | 'requireUser'> &
	Pick<UserRows, 'patchUser'>;

export function demoSecurity({ db, localize, patchUser, requireUser }: Dependencies): SecurityOperations {
	/** As the API: whether a tenant this person works in requires a second factor. */
	function twoFactorRequiredOf(userId: UserId): boolean {
		const mine = db
			.table('memberships')
			.filter((membership) => membership.userId === userId && membership.status === 'active');
		return db
			.table('tenants')
			.some((tenant) => tenant.requireTwoFactor && mine.some((membership) => membership.tenantId === tenant.id));
	}

	return {
		changePassword(current: string, next: string): Promise<void> {
			return db.request(() => {
				const userId = requireUser();
				const user = db.table('users').find((row) => row.id === userId);
				if (!user || user.password !== current) {
					throw new ApiError('validation', localize('error.validation'), {
						current: localize('error.ws.wrong_password'),
					});
				}
				if (next.length < 8) {
					throw new ApiError('validation', localize('error.validation'), {
						next: localize('error.ws.password_too_short'),
					});
				}
				patchUser(userId, { password: next });
			}, ['users']);
		},

		startTwoFactor(): Promise<{ secret: string }> {
			return Promise.resolve({ secret: '' });
		},

		setTwoFactor({ enabled, code }: TwoFactorChange): Promise<string[]> {
			return db.request(() => {
				if (enabled && code.trim() !== '123456') {
					throw new ApiError('validation', localize('error.validation'), {
						code: localize('error.ws.invalid_code'),
					});
				}
				const userId = requireUser();
				if (!enabled && twoFactorRequiredOf(userId))
					throw new ApiError('conflict', localize('error.two_factor_required'));
				patchUser(userId, { twoFactorEnabled: enabled });
				return [];
			}, ['users']);
		},

		sessions() {
			return db.request(() => db.table('sessions').filter((row) => row.userId === requireUser() && !row.endedAt));
		},

		revokeSession(id: SessionId): Promise<void> {
			return db.request(() => {
				const userId = requireUser();
				db.replace(
					'sessions',
					db.table('sessions').filter((row) => !(row.id === id && row.userId === userId)),
				);
			}, ['sessions']);
		},
	};
}
