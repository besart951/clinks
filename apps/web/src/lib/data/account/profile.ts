import type { UserId } from '@clinks/domain/ids';
import type { ProfileOperations } from '../account.ts';
import { type ProfileChanges } from '../account.ts';
import { ApiError } from '../api-error.ts';
import type { AccountConnection } from './connection.ts';
import { accountSnapshot } from './reads.ts';

export function remoteProfile({ db, caller, client, refreshAccount }: AccountConnection): ProfileOperations {
	/** The account `RemoteAuthGateway.loadAccount` last put into the cache. */
	function snapshotFor(userId: UserId) {
		const snapshot = accountSnapshot(db, userId);
		return snapshot
			? Promise.resolve(snapshot)
			: Promise.reject(new ApiError('unauthorized', caller.localize('error.unauthorized')));
	}

	return {
		emailEditable: false,
		deleteAccount: null,
		snapshotFor,
		async updateProfile(changes: ProfileChanges) {
			const { email: _, ...fields } = changes;
			await client.request('POST', '/me/profile', fields);
			await refreshAccount();
			return (await snapshotFor(caller.userId()!)).user;
		},
	};
}
