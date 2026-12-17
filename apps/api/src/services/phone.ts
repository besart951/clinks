import type { Tx } from '@clinks/db/scope';
import type { AccessClaims } from '../tokens.ts';
import type { Caller, Services } from './context.ts';
import { compactVerify, importSPKI } from 'jose';
import { hashSecret, randomToken, randomCode, sameBytes, recoveryCode, uuid } from '../crypto.ts';
import { ApiError, forbidden } from '../errors.ts';
import { audit } from './audit.ts';
import { enforceRateLimit } from '../rate-limit.ts';

export async function requestPhone(tx: Tx, userId: string, id: string, now: Date, label: string) {
	const number = randomCode().slice(-2),
		secret = randomToken(),
		nonce = randomToken();
	await tx
		.insertInto('auth.phoneRequests')
		.values({
			id,
			userId,
			nonce,
			label: label.slice(0, 140),
			numberHash: hashSecret(nonce + number),
			browserHash: hashSecret(secret),
			attempts: 0,
			state: 'pending',
			expiresAt: new Date(now.getTime() + 90000),
		})
		.execute();
	return { number, secret };
}
async function verifyProof(key: string, proof: string, text: string) {
	try {
		const publicKey = await importSPKI('-----BEGIN PUBLIC KEY-----\n' + key + '\n-----END PUBLIC KEY-----', 'RS256');
		const result = await compactVerify(proof, publicKey, { algorithms: ['RS256'] });
		if (sameBytes(result.payload, Buffer.from(text))) return;
	} catch {
		/* malformed, unsupported or invalid signature */
	}
	throw forbidden();
}
export async function phoneStatus(services: Services, claims: AccessClaims) {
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
		? await services.db
				.selectFrom('auth.phoneRequests as p')
				.innerJoin('auth.oneTimeTokens as t', 't.id', 'p.id')
				.select(['p.nonce', 'p.label', 'p.expiresAt'])
				.where('p.userId', '=', claims.sub)
				.where('t.usedAt', 'is', null)
				.where('p.state', '=', 'pending')
				.where('p.expiresAt', '>', services.now())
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
export async function pairPhone(
	services: Services,
	claims: AccessClaims,
	input: { token: string; publicKey: string; proof: string; label: string },
) {
	const userId = claims.sub;
	await enforceRateLimit(services.limiter, 'phone:pair:' + userId, 8);
	await verifyProof(input.publicKey, input.proof, 'clinks.pair.' + input.token);
	return services.db.transaction().execute(async (tx) => {
		await lockAccount(tx, userId);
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
		const available = await hasCodes(tx, userId);
		const codes = available ? [] : Array.from({ length: 10 }, recoveryCode);
		await tx
			.updateTable('auth.phoneLinks')
			.set({
				pendingFamily: claims.sid,
				pendingKey: input.publicKey,
				pendingLabel: input.label,
				codeHashes: codes.map((value) => Buffer.from(hashSecret(value)).toString('hex')),
				expiresAt: new Date(services.now().getTime() + 300000),
			})
			.where('id', '=', link.id)
			.execute();
		return { id: link.id, recoveryCodes: codes };
	});
}

function lockAccount(tx: Tx, userId: string) {
	return tx
		.selectFrom('auth.credentials')
		.select('userId')
		.where('userId', '=', userId)
		.forUpdate()
		.executeTakeFirstOrThrow();
}
function hasCodes(tx: Tx, userId: string) {
	return tx
		.selectFrom('auth.recoveryCodes')
		.select('id')
		.where('userId', '=', userId)
		.where('usedAt', 'is', null)
		.executeTakeFirst();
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
	services: Services,
	claims: AccessClaims,
	input: { id: string; proof: string },
	caller: Caller,
) {
	const userId = claims.sub;
	await enforceRateLimit(services.limiter, 'phone:confirm:' + userId, 10);
	const text = 'clinks.confirm.' + input.id;
	await services.db.transaction().execute(async (tx) => {
		await lockAccount(tx, userId);
		const current = await currentPhone(tx, claims);
		// Retrying after losing the commit response must not issue another set of recovery codes.
		if (current?.id === input.id) return verifyProof(current.publicKey, input.proof, text);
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
		await verifyProof(link.pendingKey, input.proof, text);
		if (!!(await hasCodes(tx, userId)) !== (link.codeHashes.length === 0)) throw new ApiError(409, 'error.conflict');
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
			await tx
				.insertInto('auth.recoveryCodes')
				.values(link.codeHashes.map((hex) => ({ id: uuid(), userId, codeHash: Buffer.from(hex, 'hex'), usedAt: null })))
				.execute();
		await audit(tx, { action: 'auth.phone_linked', actorId: userId, target: link.id }, caller);
	});
}

export async function answerPhone(
	services: Services,
	claims: AccessClaims,
	input: { nonce: string; proof: string; answer: string },
	caller: Caller,
) {
	const userId = claims.sub;
	await enforceRateLimit(services.limiter, 'phone:answer:' + userId, 20);
	const success = await services.db.transaction().execute(async (tx) => {
		const device = await tx
			.selectFrom('auth.phoneDevices')
			.select(['publicKey', 'id'])
			.where('userId', '=', userId)
			.where('familyId', '=', claims.sid)
			.where('revokedAt', 'is', null)
			.forShare()
			.executeTakeFirst();
		if (!device) throw forbidden();
		await verifyProof(device.publicKey, input.proof, 'clinks.login.' + input.nonce + '.' + input.answer);
		const row = await tx
			.selectFrom('auth.phoneRequests')
			.selectAll()
			.where('nonce', '=', input.nonce)
			.where('userId', '=', userId)
			.forUpdate()
			.executeTakeFirst();
		if (!row || row.state !== 'pending' || row.expiresAt <= services.now()) return false;
		const approved = sameBytes(row.numberHash, hashSecret(row.nonce + input.answer));
		const deny = input.answer === 'deny';
		const state = approved ? 'approved' : deny || row.attempts >= 2 ? 'denied' : 'pending';
		await tx
			.updateTable('auth.phoneRequests')
			.set({ state, attempts: row.attempts + 1 })
			.where('id', '=', row.id)
			.execute();
		if (state === 'denied')
			await tx
				.updateTable('auth.oneTimeTokens')
				.set({ usedAt: services.now() })
				.where('id', '=', row.id)
				.where('usedAt', 'is', null)
				.execute();
		await audit(tx, { action: 'auth.phone_' + state, actorId: userId, target: device.id }, caller);
		return approved || deny;
	});
	if (!success) throw new ApiError(400, 'error.ws.invalid_code');
}
