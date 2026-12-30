import { sql } from 'kysely';
import type { PushRegistration } from '@clinks/contracts/messaging/push';
import type { AccessClaims } from '../../tokens.ts';
import type { Services, WithSecrets, Caller } from '../context.ts';
import { hashSecret } from '../../crypto.ts';
import { forbidden } from '../../errors.ts';
import { enforceRateLimit } from '../../rate-limit.ts';
import { audit } from '../audit.ts';

type PushAvailability = { available: () => boolean };
type Dependencies = Pick<Services, 'db' | 'limiter'> & PushAvailability & WithSecrets<'seal'>;

export async function pushState(services: Pick<Services, 'db'> & PushAvailability, claims: AccessClaims) {
	const row = await services.db
		.selectFrom('auth.pushDevices')
		.select(['login', 'activity'])
		.where('familyId', '=', claims.sid)
		.where('userId', '=', claims.sub)
		.executeTakeFirst();
	return {
		available: services.available(),
		login: row?.login ?? false,
		activity: row?.activity ?? false,
	};
}

export async function registerPush(
	services: Dependencies,
	claims: AccessClaims,
	input: PushRegistration,
	caller: Caller,
) {
	await enforceRateLimit(services.limiter, 'push:' + claims.sub, 30);
	const { token, login, activity } = input;
	if ((login || activity) && (!token || !services.available())) throw forbidden();
	const familyId = claims.sid,
		userId = claims.sub;
	await services.db.transaction().execute(async (tx) => {
		if (!token || !(login || activity)) {
			await tx.deleteFrom('auth.pushDevices').where('familyId', '=', familyId).where('userId', '=', userId).execute();
		} else {
			const tokenHash = hashSecret(token);
			// Only a transfer to another session must cascade to the previous owner's queue.
			await tx
				.deleteFrom('auth.pushDevices')
				.where('tokenHash', '=', tokenHash)
				.where('familyId', '!=', familyId)
				.execute();
			const preferences = {
				login,
				activity,
				tokenHash,
				locale: caller.locale,
				sealedToken: await services.secrets.seal(token, 'push:' + familyId),
			};
			await tx
				.insertInto('auth.pushDevices')
				.values({ familyId, userId, ...preferences })
				.onConflict((oc) =>
					oc
						.column('familyId')
						.doUpdateSet(preferences)
						.where(sql<boolean>`push_devices.user_id=${userId}`),
				)
				.execute();
			if (!login || !activity) {
				await tx
					.deleteFrom('auth.pushQueue')
					.where('familyId', '=', familyId)
					.where('requestId', login ? 'is' : 'is not', null)
					.execute();
			}
		}
		await audit(tx, { action: 'auth.push_changed', actorId: userId, target: familyId }, caller);
	});
}
