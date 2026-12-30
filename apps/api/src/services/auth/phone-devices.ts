import type { AccessClaims } from '../../tokens.ts';
import type { Caller, Services } from '../context.ts';
import { ApiError } from '../../errors.ts';
import { audit } from '../audit.ts';
import type { SessionService } from './sessions.ts';
import { lockDeviceAccount } from './device-sessions.ts';
import { openPhoneRequests } from './phone-login.ts';
export async function phoneStatus(services: Pick<Services, 'db' | 'now'>, claims: AccessClaims) {
	const staged = await services.db
		.selectFrom('auth.phoneLinks')
		.select('id')
		.where('userId', '=', claims.sub)
		.where('pendingFamily', 'is not', null)
		.where('expiresAt', '>', services.now())
		.executeTakeFirst();
	const rows = await services.db
		.selectFrom('auth.phoneDevices')
		.select(['id', 'label', 'familyId'])
		.where('userId', '=', claims.sub)
		.where('revokedAt', 'is', null)
		.execute();
	const devices = rows.map(({ id, label, familyId }) => ({ id, label, current: familyId === claims.sid }));
	const pending = devices.some((d) => d.current)
		? await openPhoneRequests(services.db, services.now())
				.select(['p.nonce', 'p.label', 'p.expiresAt'])
				.where('p.userId', '=', claims.sub)
				.where('p.state', '=', 'pending')
				.orderBy('p.expiresAt', 'desc')
				.limit(4)
				.execute()
		: [];
	return {
		awaitingConfirmation: !!staged,
		devices,
		requests: pending.map((r) => ({ ...r, expiresAt: r.expiresAt.toISOString() })),
	};
}

export async function revokePhone(
	services: Pick<Services, 'db' | 'now'>,
	sessions: Pick<SessionService, 'revokeFamily'>,
	claims: AccessClaims,
	id: string,
	caller: Caller,
) {
	return services.db.transaction().execute(async (tx) => {
		await lockDeviceAccount(tx, claims, services.now);
		const device = await tx
			.selectFrom('auth.phoneDevices')
			.select('familyId')
			.where('id', '=', id)
			.where('userId', '=', claims.sub)
			.where('revokedAt', 'is', null)

			.executeTakeFirst();
		if (!device) throw new ApiError(404, 'error.ws.not_found');
		await sessions.revokeFamily(claims.sub, device.familyId, tx);
		await tx.deleteFrom('auth.phoneLinks').where('userId', '=', claims.sub).execute();
		await tx
			.updateTable('auth.oneTimeTokens')
			.set({ usedAt: services.now() })
			.where('userId', '=', claims.sub)
			.where('purpose', '=', 'two_factor')
			.where('usedAt', 'is', null)
			.execute();
		await audit(tx, { actorId: claims.sub, action: 'auth.phone_revoked', target: id }, caller);
	});
}
