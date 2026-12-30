import { phoneLinkLifetimeMs, phoneConfirmationLifetimeMs } from '@clinks/domain/phone-pairing';
import type { Tx } from '@clinks/db/scope';
import type { AccessClaims } from '../../tokens.ts';
import type { Caller, Services } from '../context.ts';
import { hashSecret, randomToken, uuid } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import { audit } from '../audit.ts';
import { enforceRateLimit } from '../../rate-limit.ts';
import { verifyPassword } from '../../passwords.ts';
import type { SecondFactor } from './second-factor.ts';
import type { VerifyPhoneProof } from '../ports/phone.ts';
import { lockDeviceAccount } from './device-sessions.ts';
import { newRecoveryCodes, storeRecoveryCodes, hasRecoveryCodes } from './recovery-codes.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'limiter'> & { verifyProof: VerifyPhoneProof };

export async function makePhoneLink(
	services: Pick<Services, 'db' | 'now' | 'limiter'>,
	factor: Pick<SecondFactor, 'check'>,
	claims: AccessClaims,
	input: { password: string; code?: string },
) {
	await enforceRateLimit(services.limiter, 'phone:start:' + claims.sub, 5);
	return services.db.transaction().execute(async (tx) => {
		const cred = await lockDeviceAccount(tx, claims, services.now);
		if (!(await verifyPassword(cred.passwordHash, input.password))) throw new ApiError(400, 'error.ws.wrong_password');
		if (
			(cred.totpEnabledAt ||
				(await tx
					.selectFrom('auth.phoneDevices')
					.select('id')
					.where('userId', '=', claims.sub)
					.where('revokedAt', 'is', null)
					.executeTakeFirst())) &&
			(!input.code || !(await factor.check(tx, cred, input.code)))
		)
			throw new ApiError(400, 'error.ws.invalid_code');
		const token = randomToken();
		await tx.deleteFrom('auth.phoneLinks').where('userId', '=', claims.sub).execute();
		await tx
			.insertInto('auth.phoneLinks')
			.values({
				id: uuid(),
				userId: claims.sub,
				tokenHash: hashSecret(token),
				expiresAt: new Date(services.now().getTime() + phoneLinkLifetimeMs),
			})
			.execute();
		return { token };
	});
}

export async function pairPhone(
	services: Dependencies,
	claims: AccessClaims,
	input: { token: string; publicKey: string; proof: string; label: string },
) {
	const userId = claims.sub;
	await enforceRateLimit(services.limiter, 'phone:pair:' + userId, 8);
	await services.verifyProof(input.publicKey, input.proof, 'clinks.pair.' + input.token);
	return services.db.transaction().execute(async (tx) => {
		await lockDeviceAccount(tx, claims, services.now);
		const link = await tx
			.selectFrom('auth.phoneLinks')
			.select('id')
			.where('userId', '=', userId)
			.where('tokenHash', '=', hashSecret(input.token))
			.where('pendingFamily', 'is', null)
			.where('expiresAt', '>', services.now())
			.forUpdate()
			.executeTakeFirst();
		if (!link) throw new ApiError(400, 'error.ws.invalid_code');
		if (await currentPhone(tx, claims)) throw new ApiError(409, 'error.conflict');
		const available = await hasRecoveryCodes(tx, userId);
		const { codes, hashes } = available ? { codes: [], hashes: [] } : newRecoveryCodes();
		await tx
			.updateTable('auth.phoneLinks')
			.set({
				pendingFamily: claims.sid,
				pendingKey: input.publicKey,
				pendingLabel: input.label,
				codeHashes: hashes.map((value) => value.toString('hex')),
				expiresAt: new Date(services.now().getTime() + phoneConfirmationLifetimeMs),
			})
			.where('id', '=', link.id)
			.execute();
		return { id: link.id, recoveryCodes: codes };
	});
}

function currentPhone(tx: Tx, claims: AccessClaims) {
	return tx
		.selectFrom('auth.phoneDevices')
		.select(['id', 'publicKey'])
		.where('familyId', '=', claims.sid)
		.where('userId', '=', claims.sub)
		.where('revokedAt', 'is', null)
		.executeTakeFirst();
}

export async function confirmPhone(
	services: Dependencies,
	claims: AccessClaims,
	input: { id: string; proof: string },
	caller: Caller,
) {
	const userId = claims.sub;
	await enforceRateLimit(services.limiter, 'phone:confirm:' + userId, 10);
	const text = 'clinks.confirm.' + input.id;
	await services.db.transaction().execute(async (tx) => {
		await lockDeviceAccount(tx, claims, services.now);
		const current = await currentPhone(tx, claims);
		// Retrying after losing the commit response must not issue another set of recovery codes.
		if (current?.id === input.id) return services.verifyProof(current.publicKey, input.proof, text);
		if (current) throw new ApiError(409, 'error.conflict');
		const link = await tx
			.deleteFrom('auth.phoneLinks')
			.where('id', '=', input.id)
			.where('userId', '=', userId)
			.where('pendingFamily', '=', claims.sid)
			.where('expiresAt', '>', services.now())
			.returningAll()
			.executeTakeFirst();
		if (!link?.pendingKey || !link.pendingLabel || !link.codeHashes) throw new ApiError(400, 'error.ws.invalid_code');
		await services.verifyProof(link.pendingKey, input.proof, text);
		if (!!(await hasRecoveryCodes(tx, userId)) !== (link.codeHashes.length === 0))
			throw new ApiError(409, 'error.conflict');
		await tx
			.insertInto('auth.phoneDevices')
			.values({
				id: link.id,
				userId,
				publicKey: link.pendingKey,
				familyId: claims.sid,
				label: link.pendingLabel,
				revokedAt: null,
			})
			.execute();
		if (link.codeHashes.length)
			await storeRecoveryCodes(
				tx,
				userId,
				link.codeHashes.map((hex) => Buffer.from(hex, 'hex')),
			);
		await audit(tx, { action: 'auth.phone_linked', actorId: userId, target: link.id }, caller);
	});
}
