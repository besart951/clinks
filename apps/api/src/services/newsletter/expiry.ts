import type { Db } from '@clinks/db/client';
import { inScope } from '@clinks/db/scope';

/** Sign-ups not confirmed within seven days are deleted, with their link. */
export async function expireSignUps(db: Db, now: Date) {
	const expired = await db
		.selectFrom('auth.oneTimeTokens')
		.select(['tenantId', 'newsletterRequestId'])
		.where('purpose', '=', 'newsletter_optin')
		.where('expiresAt', '<=', now)
		.where('newsletterRequestId', 'is not', null)
		.execute();
	for (const row of expired)
		await inScope(db, { tenantId: row.tenantId!, userId: null }, (tx) =>
			tx.deleteFrom('newsletterRequests').where('id', '=', row.newsletterRequestId!).execute(),
		);
	return expired.length;
}
