import { sql } from 'kysely';
import { dispatchMail, type DeliveryServices } from './dispatch.ts';
import type { DeliveryJob, DeliveryQueue } from './worker.ts';

export function outboxQueue(services: DeliveryServices): DeliveryQueue {
	return {
		async claim(batch) {
			const now = services.now();
			const { rows } = await sql<DeliveryJob>`
			UPDATE auth.mail_queue SET locked_until = ${new Date(now.getTime() + 5 * 60_000)}
			WHERE outbox_id IN (
				SELECT outbox_id FROM auth.mail_queue
				WHERE due_at <= ${now} AND (locked_until IS NULL OR locked_until < ${now})
				ORDER BY due_at LIMIT ${batch}
				FOR UPDATE SKIP LOCKED
			)
			RETURNING outbox_id, tenant_id`.execute(services.db);
			return rows;
		},
		deliver: (job) => dispatchMail(services, job),
	};
}
