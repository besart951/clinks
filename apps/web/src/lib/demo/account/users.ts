import { newId, type UserId } from '@clinks/domain/ids';
import type { User } from '@clinks/domain/tenancy';
import { type Caller, type Member } from '../../data/account.ts';
import { ApiError } from '../../data/api-error.ts';
import type { TableEditor } from '../../data/database.ts';
import { stamp } from '../../data/database.ts';

export function memberUser({ id, email, firstName, lastName, avatarColor, avatarDataUrl }: User): Member['user'] {
	return { id, email, firstName, lastName, avatarColor, avatarDataUrl };
}
export function userRows(db: TableEditor, localize: Caller['localize']) {
	function insertUser(
		fields: Pick<User, 'email' | 'firstName' | 'lastName' | 'password' | 'avatarColor' | 'emailVerified'>,
	) {
		const user = stamp<User>({
			id: newId(),
			...fields,
			avatarDataUrl: null,
			twoFactorEnabled: false,
			locale: 'de-CH',
			globalRole: null,
			notificationPreferences: { inApp: true, email: true, push: false, digest: 'daily' },
			mailSignature: '',
		});
		db.table('users').push(user);
		return user;
	}
	function findUser(userId: UserId): User {
		const user = db.table('users').find((row) => row.id === userId);
		if (!user) throw new ApiError('not_found', localize('error.user_not_found'));
		return user;
	}

	function patchUser(userId: UserId, changes: Partial<User>): User {
		const user = findUser(userId);
		const next = { ...user, ...changes, id: user.id, revision: user.revision + 1, updatedAt: new Date().toISOString() };
		db.replace(
			'users',
			db.table('users').map((row) => (row.id === userId ? next : row)),
		);
		return next;
	}

	return { findUser, patchUser, insertUser };
}
export type UserRows = ReturnType<typeof userRows>;
