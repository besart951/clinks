import { type UserId } from '@clinks/domain/ids';
import type { User } from '@clinks/domain/tenancy';
import type { ProfileChanges, ProfileOperations } from '../../data/account.ts';
import { type AccountSnapshot } from '../../data/account.ts';
import { accountSnapshot } from '../../data/account/reads.ts';
import { ApiError } from '../../data/api-error.ts';
import type { TableTransaction } from '../../data/database.ts';
import type { AccountAccess } from './access.ts';
import type { MembershipPolicy } from './membership-policy.ts';
import type { UserRows } from './users.ts';

type Dependencies = { db: TableTransaction } & Pick<AccountAccess, 'localize' | 'requireUser'> &
	Pick<UserRows, 'patchUser'> &
	Pick<MembershipPolicy, 'protectFinalAdministrator'>;

export function demoProfile({
	db,
	localize,
	patchUser,
	protectFinalAdministrator,
	requireUser,
}: Dependencies): ProfileOperations {
	return {
		emailEditable: true,
		snapshotFor(userId: UserId): Promise<AccountSnapshot> {
			return db.request(() => {
				const snapshot = accountSnapshot(db, userId);
				if (!snapshot) throw new ApiError('unauthorized', localize('error.unauthorized'));
				return snapshot;
			});
		},

		updateProfile(changes: ProfileChanges): Promise<User> {
			return db.request(() => {
				const userId = requireUser();
				if (changes.firstName !== undefined && !changes.firstName.trim()) {
					throw new ApiError('validation', localize('error.validation'), {
						firstName: localize('error.ws.required'),
					});
				}
				if (changes.email !== undefined && !/^\S+@\S+\.\S+$/.test(changes.email)) {
					throw new ApiError('validation', localize('error.validation'), {
						email: localize('error.ws.invalid_email'),
					});
				}
				return patchUser(userId, changes);
			}, ['users']);
		},

		deleteAccount(password: string): Promise<void> {
			return db.request(() => {
				const userId = requireUser();
				const user = db.table('users').find((row) => row.id === userId);
				if (!user || user.password !== password) {
					throw new ApiError('validation', localize('error.validation'), {
						password: localize('error.ws.wrong_password'),
					});
				}
				for (const membership of db
					.table('memberships')
					.filter((row) => row.userId === userId && row.status === 'active')) {
					const next = { ...membership, status: 'inactive' as const };
					protectFinalAdministrator(membership.tenantId, membership, next);
				}
				db.replace(
					'memberships',
					db.table('memberships').map((row) => (row.userId === userId ? { ...row, status: 'inactive' as const } : row)),
				);
				db.replace(
					'users',
					db.table('users').filter((row) => row.id !== userId),
				);
				// Personal senders go with the account (the signature is on the user), as ON DELETE CASCADE does.
				db.replace(
					'mailSenders',
					db.table('mailSenders').filter((row) => row.userId !== userId),
				);
			}, ['users', 'memberships', 'mailSenders']);
		},
	};
}
