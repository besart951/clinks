import type { Db } from '@clinks/db/client';
import { inScope, type Tx } from '@clinks/db/scope';
import type { OrderDates } from '@clinks/domain/care-services';
import { sql } from 'kysely';
import { notify, retire } from './order-reminders.ts';
import { dueOrders, orderRecipients } from './order-review.ts';

async function reconcile(tx: Tx, tenantId: string, now: Date) {
	const { zone, recipients } = await orderRecipients(tx, tenantId);
	const due = recipients.size ? await dueOrders(tx, tenantId, zone, now) : new Map<string, OrderDates>();
	await retire(tx, tenantId, now, recipients, due);
	const created = await notify(tx, tenantId, recipients, due);
	// Advance to the next calendar day at the tenant, including 23/25 hour days.
	await tx
		.updateTable('auth.orderReviewQueue')
		.set({
			checkAfter: sql<Date>`(date_trunc('day',${now}::timestamptz at time zone ${zone}) + interval '1 day') at time zone ${zone}`,
		})
		.where('tenantId', '=', tenantId)
		.execute();
	return created;
}

export async function checkOrderNotices(db: Db, now: Date) {
	const workspaces = await db
		.selectFrom('auth.orderReviewQueue')
		.select('tenantId')
		.where('checkAfter', '<=', now)
		.orderBy('checkAfter')
		.execute();
	let total = 0;
	const failures: unknown[] = [];
	for (const { tenantId } of workspaces) {
		try {
			total += await inScope(db, { tenantId, userId: null }, async (tx) => {
				const job = await tx
					.selectFrom('auth.orderReviewQueue')
					.select('tenantId')
					.where('tenantId', '=', tenantId)
					.where('checkAfter', '<=', now)
					.forUpdate()
					.skipLocked()
					.executeTakeFirst();
				return job ? reconcile(tx, tenantId, now) : 0;
			});
		} catch (error) {
			failures.push(error);
		}
	}
	if (failures.length) throw new AggregateError(failures, 'Order review failed');
	return total;
}
