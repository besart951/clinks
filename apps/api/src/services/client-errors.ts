import type { ClientErrorGroup, ClientErrorReport } from '@clinks/contracts/client-errors';
import type { Db } from '@clinks/db/client';
import { sql } from 'kysely';
import { hashSecret } from '../crypto.ts';
import { forbidden } from '../errors.ts';
import { enforceRateLimit } from '../rate-limit.ts';
import type { AccessClaims } from '../tokens.ts';
import type { Caller, Services } from './context.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'limiter'>;

const limits = { message: 500, stack: 4_000, path: 200, version: 64, userAgent: 200 };
/** How long a fault that no longer occurs stays in the list. */
const kept = 90 * 24 * 60 * 60_000;

/** The message and the first frame of the stack tell one fault from another; line noise after that does not. */
function fingerprint(message: string, stack: string): Buffer {
	const frame = stack.split('\n').find((line) => /^\s*at\s|@/u.test(line)) ?? '';
	return hashSecret(message + '\n' + frame.trim());
}

/**
 * The web app's error log: devices report unhandled errors, the operator reads them grouped. Anyone can report
 * (errors also happen before sign-in), so reports are limited per address, cut to size and never echo anything back.
 */
export class ClientErrors {
	readonly #services: Dependencies;

	constructor(services: Dependencies) {
		this.#services = services;
	}

	async report(input: Required<ClientErrorReport>, caller: Caller): Promise<void> {
		await enforceRateLimit(this.#services.limiter, `client-error:${caller.ip ?? 'unknown'}`, 30);
		const now = this.#services.now();
		const message = input.message.slice(0, limits.message);
		const stack = input.stack.slice(0, limits.stack);
		const { rows } = await sql<{ count: number }>`
			INSERT INTO auth.client_errors AS seen
				(fingerprint, app_version, message, stack, path, user_agent, first_seen_at, last_seen_at)
			VALUES (
				${fingerprint(message, stack)}, ${input.version.slice(0, limits.version)}, ${message}, ${stack},
				${input.path.slice(0, limits.path)}, ${caller.device.slice(0, limits.userAgent)}, ${now}, ${now}
			)
			ON CONFLICT (fingerprint, app_version) DO UPDATE SET
				count = seen.count + 1, last_seen_at = EXCLUDED.last_seen_at,
				path = EXCLUDED.path, user_agent = EXCLUDED.user_agent
			RETURNING count
		`.execute(this.#services.db);
		// A fault seen for the first time goes to the server log, where the operator's alerts read.
		if (rows[0].count === 1)
			console.error(JSON.stringify({ event: 'client.error', version: input.version, path: input.path, message }));
	}

	/** The most recent faults first. Only for super administrators. */
	async list(claims: AccessClaims): Promise<ClientErrorGroup[]> {
		const user = await this.#services.db
			.selectFrom('users')
			.select('globalRole')
			.where('id', '=', claims.sub)
			.executeTakeFirst();
		if (user?.globalRole !== 'super_administrator') throw forbidden();
		const rows = await this.#services.db
			.selectFrom('auth.clientErrors')
			.selectAll()
			.orderBy('lastSeenAt', 'desc')
			.limit(200)
			.execute();
		return rows.map((row) => ({
			id: row.id,
			message: row.message,
			stack: row.stack,
			path: row.path,
			version: row.appVersion,
			userAgent: row.userAgent,
			count: row.count,
			firstSeenAt: row.firstSeenAt.toISOString(),
			lastSeenAt: row.lastSeenAt.toISOString(),
		}));
	}
}

/** Faults not seen for 90 days. */
export async function pruneClientErrors(db: Db, now: Date): Promise<number> {
	const pruned = await db
		.deleteFrom('auth.clientErrors')
		.where('lastSeenAt', '<=', new Date(now.getTime() - kept))
		.executeTakeFirst();
	return Number(pruned.numDeletedRows);
}
