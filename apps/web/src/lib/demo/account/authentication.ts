import { type UserId } from '@clinks/domain/ids';
import type { User } from '@clinks/domain/tenancy';
import { ApiError } from '../../data/api-error.ts';
import type { TableTransaction } from '../../data/database.ts';
import type { AccountAccess } from './access.ts';
import type { UserRows } from './users.ts';

type Dependencies = { db: TableTransaction } & Pick<AccountAccess, 'localize' | 'authError'> &
	Pick<UserRows, 'patchUser' | 'insertUser'>;

export function demoAuthentication({ db, authError, insertUser, localize, patchUser }: Dependencies) {
	return {
		signIn(email: string, password: string): Promise<User> {
			return db.request(() => {
				const user = db.table('users').find((row) => row.email.toLowerCase() === email.trim().toLowerCase());
				if (!user || user.password !== password) throw authError('unauthorized', 'error.invalid_credentials');
				return user;
			});
		},

		verifyTwoFactor(code: string): Promise<void> {
			return db.request(() => {
				if (code.trim() !== '123456') throw authError('validation', 'error.ws.invalid_code');
			});
		},

		signUp(input: { firstName: string; lastName: string; email: string; password: string }): Promise<User> {
			return db.request(() => {
				const email = input.email.trim().toLowerCase();
				const fields: { [field: string]: string } = {};
				if (!input.firstName.trim()) fields.firstName = localize('error.ws.required');
				if (!input.lastName.trim()) fields.lastName = localize('error.ws.required');
				if (!/^\S+@\S+\.\S+$/.test(email)) fields.email = localize('error.ws.invalid_email');
				if (input.password.length < 8) fields.password = localize('error.ws.password_too_short');
				if (db.table('users').some((row) => row.email === email)) fields.email = localize('error.email_taken');
				if (Object.keys(fields).length > 0) throw new ApiError('validation', localize('error.validation'), fields);
				return insertUser({
					email,
					firstName: input.firstName.trim(),
					lastName: input.lastName.trim(),
					password: input.password,
					avatarColor: '#0f766e',
					emailVerified: false,
				});
			}, ['users']);
		},

		verifyEmail(userId: UserId, code: string): Promise<User> {
			return db.request(() => {
				if (code.trim() !== '000000') throw authError('validation', 'error.ws.invalid_code');
				return patchUser(userId, { emailVerified: true });
			}, ['users']);
		},

		requestPasswordReset(_email: string): Promise<void> {
			return db.request(() => undefined);
		},

		/** The demo mail is never sent; its code is always 000000. */
		resetPassword(email: string, code: string, password: string): Promise<void> {
			return db.request(() => {
				if (code.trim() !== '000000') {
					throw authError('validation', 'error.ws.invalid_code', {
						code: localize('error.ws.invalid_code'),
					});
				}
				if (password.length < 8) {
					throw new ApiError('validation', localize('error.validation'), {
						password: localize('error.ws.password_too_short'),
					});
				}
				const user = db.table('users').find((row) => row.email === email.trim().toLowerCase());
				if (user) patchUser(user.id, { password });
			}, ['users']);
		},
	};
}
