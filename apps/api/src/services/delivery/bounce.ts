import { inScope } from '@clinks/db/scope';
import type { Services } from '../context.ts';
import { settle } from './settlement.ts';

export async function bounce(
	services: Pick<Services, 'db' | 'now'>,
	outboxId: string,
	tenantId: string,
	report: string,
) {
	if (!isHardBounce(report)) return;
	await inScope(services.db, { tenantId, userId: null }, async (tx) => {
		const mail = await tx.selectFrom('mailOutbox').select(['recipient']).where('id', '=', outboxId).executeTakeFirst();
		if (!mail) return;
		await settle(tx, outboxId, 'bounced', services.now());
		await tx
			.insertInto('mailSuppressions')
			.values({ tenantId, address: mail.recipient.toLowerCase(), scope: 'all', reason: 'bounced' })
			.onConflict((conflict) => conflict.doNothing())
			.execute();
	});
}

/**
 * A delivery status notification (RFC 3464) reports `Status: 5.x.x` for a permanent failure; plain-text bounces
 * without one count as hard when they name a 5.x.x code and no 4.x.x status.
 */
function isHardBounce(report: string) {
	if (/\bStatus:\s*5\.\d+\.\d+/i.test(report)) return true;
	return !/\bStatus:\s*4\./i.test(report) && /\b5\.\d\.\d\b/.test(report);
}
