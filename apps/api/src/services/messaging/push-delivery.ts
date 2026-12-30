import { sql } from 'kysely';
import type { Services, WithSecrets } from '../context.ts';
import { pickLocale, translate } from '../../i18n.ts';
import type { DeliverPush } from '../ports/push.ts';

type Delivery = Pick<Services, 'db' | 'now'> & WithSecrets<'open'>;

export async function sendPushBatch(services: Delivery, deliver: DeliverPush) {
	const { db, now } = services;
	const time = now();
	await db.deleteFrom('auth.pushQueue').where('expiresAt', '<=', time).execute();
	// Lease atomically across instances. A network failure leaves the job for a retry.
	const { rows } = await sql<{
		id: string;
	}>`UPDATE auth.push_queue SET next_at=${time}::timestamptz+interval '20 seconds'
 WHERE id IN (SELECT id FROM auth.push_queue WHERE next_at<=${time} ORDER BY next_at LIMIT 12 FOR UPDATE SKIP LOCKED) RETURNING id`.execute(
		db,
	);
	const results = await Promise.allSettled(
		rows.map(async ({ id }) => {
			const row = await db
				.selectFrom('auth.pushQueue as q')
				.innerJoin('auth.pushDevices as d', 'q.familyId', 'd.familyId')
				.innerJoin('auth.refreshTokens as r', 'r.familyId', 'q.familyId')
				.leftJoin('auth.phoneRequests as p', 'p.id', 'q.requestId')
				.leftJoin('auth.oneTimeTokens as t', 't.id', 'p.id')
				.select(['q.requestId', 'q.expiresAt', 'd.sealedToken', 'd.familyId', 'd.locale', 'd.tokenHash'])
				.where('q.id', '=', id)
				.whereRef('r.userId', '=', 'd.userId')
				.where('r.revokedAt', 'is', null)
				.where('r.replacedAt', 'is', null)
				.where('r.expiresAt', '>', time)
				.where((eb) =>
					eb.or([
						eb.and([eb('q.requestId', 'is', null), eb('d.activity', '=', true)]),
						eb.and([
							eb('d.login', '=', true),
							eb('p.state', '=', 'pending'),
							eb('t.usedAt', 'is', null),
							eb.exists(
								eb
									.selectFrom('auth.phoneDevices as a')
									.select('a.id')
									.whereRef('a.familyId', '=', 'd.familyId')
									.whereRef('a.userId', '=', 'd.userId')
									.where('a.revokedAt', 'is', null),
							),
						]),
					]),
				)
				.executeTakeFirst();
			if (row) {
				const ttl = Math.floor((row.expiresAt.getTime() - now().getTime()) / 1000);
				if (ttl > 0) {
					const token = await services.secrets.open(row.sealedToken, 'push:' + row.familyId);
					const body = translate(
						pickLocale(row.locale),
						row.requestId ? 'ui.mobile.push_request' : 'ui.mobile.push_update',
					);
					if ((await deliver(token, body, ttl)) === 'expired')
						await db
							.deleteFrom('auth.pushDevices')
							.where('familyId', '=', row.familyId)
							.where('tokenHash', '=', row.tokenHash)
							.execute();
				}
			}
			await db.deleteFrom('auth.pushQueue').where('id', '=', id).execute();
		}),
	);

	// Report failures only once all the other leases have finished. Failed jobs remain queued.
	const errors = results.flatMap((result) => (result.status === 'rejected' ? [result.reason] : []));
	if (errors.length) throw new AggregateError(errors, 'Push delivery failed');
}
