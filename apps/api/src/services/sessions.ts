import type { DeviceSessionDto, SessionResponse } from '@clinks/contracts/auth';
import type { Db } from '@clinks/db/client';
import { inScope, setScope, type Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import { hashSecret, randomToken, uuid } from '../crypto.ts';
import { ApiError, unauthorized } from '../errors.ts';
import type { AccessClaims } from '../tokens.ts';
import type { Caller, Services } from './context.ts';
import { admitsMember } from './two-factor-policy.ts';

const refreshTokenLifetime = 30 * 24 * 60 * 60_000;
/** Two tabs may refresh with the same cookie at once; a reuse this soon is not treated as theft. */
const reuseGrace = 30_000;

/** Concurrent refresh within the grace window: rejected like 401 without revoking the session or wiping the cookie. */
export class ConcurrentRefreshError extends ApiError {
	constructor() {
		super(401, 'error.unauthorized');
		this.name = 'ConcurrentRefreshError';
	}
}

export type OpenedSession = SessionResponse & { refreshToken: string; familyId: string };

/**
 * Signed-in devices. Each device is a family of refresh tokens: every refresh replaces the token, and
 * presenting a replaced token again (stolen and used twice) revokes the whole family.
 */
export class SessionService {
	readonly #services: Services;

	constructor(services: Services) {
		this.#services = services;
	}

	/** Signs a user in on a new device, in their preferred tenant or their first one. */
	async open(userId: string, caller: Caller, preferredTenant: string | null = null): Promise<OpenedSession> {
		return this.#services.db.transaction().execute((tx) => this.openIn(tx, userId, caller, preferredTenant));
	}

	/** Bind issuing the session to the credential transition that authorized it. */
	async openIn(tx: Tx, userId: string, caller: Caller, preferredTenant: string | null = null): Promise<OpenedSession> {
		const tenantId = preferredTenant ?? (await this.#firstTenant(tx, userId));
		const familyId = uuid();
		const refreshToken = await this.#storeRefreshToken({ familyId, userId, tenantId, caller }, tx);
		return { ...(await this.#access(userId, tenantId, familyId, tx)), refreshToken, familyId };
	}

	async refresh(refreshToken: string, caller: Caller): Promise<OpenedSession> {
		const { db, now } = this.#services;
		const current = now();
		const outcome = await db.transaction().execute(async (tx) => {
			const initial = await tx
				.selectFrom('auth.refreshTokens')
				.select(['id', 'familyId', 'userId'])
				.where('tokenHash', '=', hashSecret(refreshToken))
				.executeTakeFirst();
			if (!initial) return { status: 'invalid' as const };
			// A password reset/change takes the credential write lock before revoking device sessions.
			await tx
				.selectFrom('auth.credentials')
				.select('userId')
				.where('userId', '=', initial.userId)
				.forShare()
				.executeTakeFirstOrThrow();
			await lockSessionFamily(tx, initial.familyId);
			const row = await tx
				.selectFrom('auth.refreshTokens')
				.selectAll()
				.where('id', '=', initial.id)
				.forUpdate()
				.executeTakeFirst();
			if (!row || row.revokedAt || row.expiresAt <= current) return { status: 'invalid' as const };
			if (row.replacedAt) {
				if (current.getTime() - row.replacedAt.getTime() > reuseGrace) {
					await this.revokeFamily(row.userId, row.familyId, tx);
					return { status: 'theft' as const };
				}
				return { status: 'grace' as const };
			}
			const replaced = await tx
				.updateTable('auth.refreshTokens')
				.set({ replacedAt: current })
				.where('id', '=', row.id)
				.where('replacedAt', 'is', null)
				.where('revokedAt', 'is', null)
				.executeTakeFirst();
			if (replaced.numUpdatedRows === 0n) return { status: 'invalid' as const };
			const member = row.tenantId ? await this.#roleIn(row.userId, row.tenantId, tx) : null;
			// The device keeps its tenant while the membership lasts; the token names it only while the tenant
			// admits the member (see `#access`).
			const tenantId = member ? row.tenantId : null;
			const role = tenantId ? await this.#roleIn(row.userId, tenantId, tx, true) : null;
			const next = await this.#storeRefreshToken({ familyId: row.familyId, userId: row.userId, tenantId, caller }, tx);
			return {
				status: 'ok' as const,
				userId: row.userId,
				tenantId: role ? tenantId : null,
				familyId: row.familyId,
				role,
				refreshToken: next,
			};
		});
		if (outcome.status === 'invalid' || outcome.status === 'theft') throw unauthorized();
		if (outcome.status === 'grace') throw new ConcurrentRefreshError();
		const { token, expiresAt } = await this.#services.tokens.issue(
			{ sub: outcome.userId, tenant_id: outcome.tenantId, role: outcome.role, sid: outcome.familyId },
			current,
		);
		return {
			accessToken: token,
			expiresAt: expiresAt.toISOString(),
			refreshToken: outcome.refreshToken,
			familyId: outcome.familyId,
		};
	}

	/** A new access token for another tenant of the same user; the device keeps its refresh token. */
	async switchTenant(claims: AccessClaims, tenantId: string): Promise<SessionResponse> {
		if ((await this.#roleIn(claims.sub, tenantId)) === null) throw unauthorized();
		await this.#services.db
			.updateTable('auth.refreshTokens')
			.set({ tenantId })
			.where('familyId', '=', claims.sid)
			.where('userId', '=', claims.sub)
			.execute();
		return this.#access(claims.sub, tenantId, claims.sid);
	}

	/** Whether the device behind an access token is still signed in. */
	async isActive(claims: AccessClaims): Promise<boolean> {
		const row = await this.#services.db
			.selectFrom('auth.refreshTokens')
			.select('id')
			.where('familyId', '=', claims.sid)
			.where('userId', '=', claims.sub)
			.where('revokedAt', 'is', null)
			.where('replacedAt', 'is', null)
			.where('expiresAt', '>', this.#services.now())
			.executeTakeFirst();
		return row !== undefined;
	}

	async list(claims: AccessClaims): Promise<DeviceSessionDto[]> {
		const rows = await this.#services.db
			.selectFrom('auth.refreshTokens')
			.select(['familyId', 'device', 'ip', 'createdAt'])
			.where('userId', '=', claims.sub)
			.where('revokedAt', 'is', null)
			.where('replacedAt', 'is', null)
			.where('expiresAt', '>', this.#services.now())
			.orderBy('createdAt', 'desc')
			.execute();
		return rows.map((row) => ({
			id: row.familyId,
			device: row.device,
			ip: row.ip,
			lastActiveAt: row.createdAt.toISOString(),
			current: row.familyId === claims.sid,
		}));
	}

	async revokeFamily(userId: string, familyId: string, tx?: Tx) {
		const work = async (dbTx: Tx) => {
			await lockSessionFamily(dbTx, familyId);
			await dbTx.deleteFrom('auth.pushDevices').where('familyId', '=', familyId).where('userId', '=', userId).execute();
			await dbTx
				.updateTable('auth.phoneDevices')
				.set({ revokedAt: this.#services.now() })
				.where('familyId', '=', familyId)
				.where('userId', '=', userId)
				.where('revokedAt', 'is', null)
				.execute();
			await dbTx
				.updateTable('auth.refreshTokens')
				.set({ revokedAt: this.#services.now() })
				.where('familyId', '=', familyId)
				.where('userId', '=', userId)
				.where('revokedAt', 'is', null)
				.execute();
		};
		if (tx) await work(tx);
		else await this.#services.db.transaction().execute(work);
	}

	async revokeByToken(refreshToken: string) {
		const row = await this.#services.db
			.selectFrom('auth.refreshTokens')
			.select(['userId', 'familyId'])
			.where('tokenHash', '=', hashSecret(refreshToken))
			.executeTakeFirst();
		if (row) await this.revokeFamily(row.userId, row.familyId);
	}

	/** After a password change or reset: every device signs in again, except the one that changed it. */
	async revokeAll(userId: string, except: string | null = null, tx?: Tx): Promise<void> {
		if (!tx)
			return this.#services.db.transaction().execute(async (inner) => {
				await this.revokeAll(userId, except, inner);
			});
		let push = tx.deleteFrom('auth.pushDevices').where('userId', '=', userId);
		let phones = tx
			.updateTable('auth.phoneDevices')
			.set({ revokedAt: this.#services.now() })
			.where('userId', '=', userId)
			.where('revokedAt', 'is', null);
		if (except) {
			push = push.where('familyId', '!=', except);
			phones = phones.where('familyId', '!=', except);
		}
		await push.execute();
		await phones.execute();
		let query = tx
			.updateTable('auth.refreshTokens')
			.set({ revokedAt: this.#services.now() })
			.where('userId', '=', userId)
			.where('revokedAt', 'is', null);
		if (except) query = query.where('familyId', '!=', except);
		await query.execute();
	}

	/**
	 * The access token for the tenant. A member the tenant does not admit yet, because it requires a second factor
	 * they have not set up, gets a token without tenant: the API and PowerSync then hand them none of its data, and
	 * they can still reach their own account to set the factor up.
	 */
	async #access(userId: string, tenantId: string | null, familyId: string, tx?: Tx): Promise<SessionResponse> {
		const role = tenantId ? await this.#roleIn(userId, tenantId, tx, true) : null;
		const { token, expiresAt } = await this.#services.tokens.issue(
			{ sub: userId, tenant_id: role ? tenantId : null, role, sid: familyId },
			this.#services.now(),
		);
		return { accessToken: token, expiresAt: expiresAt.toISOString() };
	}

	async #storeRefreshToken(
		input: { familyId: string; userId: string; tenantId: string | null; caller: Caller },
		tx?: Tx,
	) {
		const token = randomToken();
		await (tx ?? this.#services.db)
			.insertInto('auth.refreshTokens')
			.values({
				id: uuid(),
				familyId: input.familyId,
				userId: input.userId,
				tenantId: input.tenantId,
				tokenHash: hashSecret(token),
				device: input.caller.device,
				ip: input.caller.ip,
				expiresAt: new Date(this.#services.now().getTime() + refreshTokenLifetime),
				replacedAt: null,
				revokedAt: null,
			})
			.execute();
		return token;
	}

	/** The role id of an active membership, or null; with `admitted` only if the tenant admits the member. */
	async #roleIn(userId: string, tenantId: string, tx?: Tx, admitted = false): Promise<string | null> {
		const query = async (dbTx: Tx) => {
			if (tx) await setScope(dbTx, { tenantId, userId });
			const row = await dbTx
				.selectFrom('memberships')
				.select('roleId')
				.where('tenantId', '=', tenantId)
				.where('userId', '=', userId)
				.where('status', '=', 'active')
				.executeTakeFirst();
			// A member the tenant does not admit yet keeps the membership and gets no role in a token.
			const role = row && (!admitted || (await admitsMember(dbTx, tenantId, userId))) ? row.roleId : null;
			if (tx) await setScope(dbTx, { tenantId: null, userId: null });
			return role;
		};
		return tx ? query(tx) : inScope(this.#services.db, { tenantId, userId }, query);
	}

	async #firstTenant(tx: Tx, userId: string): Promise<string | null> {
		await setScope(tx, { tenantId: null, userId });
		const row = await tx
			.selectFrom('memberships')
			.select('tenantId')
			.where('userId', '=', userId)
			.where('status', '=', 'active')
			.orderBy('createdAt')
			.executeTakeFirst();
		await setScope(tx, { tenantId: null, userId: null });
		return row?.tenantId ?? null;
	}
}

export async function pruneExpiredTokens(db: Db, now: Date): Promise<{ refreshTokens: number; oneTimeTokens: number }> {
	await db.deleteFrom('auth.phoneLinks').where('expiresAt', '<=', now).execute();
	await db.deleteFrom('auth.pushQueue').where('expiresAt', '<=', now).execute();
	await db
		.deleteFrom('auth.pushDevices')
		.where((eb) =>
			eb.not(
				eb.exists(
					eb
						.selectFrom('auth.refreshTokens as r')
						.select('r.id')
						.whereRef('r.familyId', '=', 'auth.pushDevices.familyId')
						.where('r.revokedAt', 'is', null)
						.where('r.replacedAt', 'is', null)
						.where('r.expiresAt', '>', now),
				),
			),
		)
		.execute();
	await db
		.updateTable('auth.phoneDevices')
		.set({ revokedAt: now })
		.where('revokedAt', 'is', null)
		.where((eb) =>
			eb.not(
				eb.exists(
					eb
						.selectFrom('auth.refreshTokens as r')
						.select('r.id')
						.whereRef('r.familyId', '=', 'auth.phoneDevices.familyId')
						.where('r.revokedAt', 'is', null)
						.where('r.replacedAt', 'is', null)
						.where('r.expiresAt', '>', now),
				),
			),
		)
		.execute();
	const [refresh, oneTime] = await Promise.all([
		db.deleteFrom('auth.refreshTokens').where('expiresAt', '<=', now).executeTakeFirst(),
		db.deleteFrom('auth.oneTimeTokens').where('expiresAt', '<=', now).executeTakeFirst(),
	]);
	return { refreshTokens: Number(refresh.numDeletedRows), oneTimeTokens: Number(oneTime.numDeletedRows) };
}

async function lockSessionFamily(tx: Tx, familyId: string) {
	await sql`select pg_advisory_xact_lock(hashtext(${`session:${familyId}`}))`.execute(tx);
}
