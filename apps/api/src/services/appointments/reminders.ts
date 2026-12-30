import type { Db } from '@clinks/db/client';
import { inScope, type Tx } from '@clinks/db/scope';
import { mailable } from '@clinks/domain/appointment-mail';
import { sql } from 'kysely';
import type { Services } from '../context.ts';
import { enqueueMail } from '../mail/outbox.ts';
import { appointmentMail, recipientOf } from './messages.ts';
import { mailedAppointment } from './projection.ts';
import { settingsOf } from './settings.ts';

type Dependencies = Pick<Services, 'db' | 'now'>;
/** Sends due reminders. Runs on the worker's timer and claims rows with SKIP LOCKED, like the campaign queue. */
export class AppointmentReminders {
	readonly #services: Dependencies;
	constructor(services: Dependencies) {
		this.#services = services;
	}

	async dispatch(): Promise<number> {
		const now = this.#services.now();
		const due = await claimDue(this.#services.db, now);
		let handled = 0;
		for (const row of due) {
			try {
				await inScope(this.#services.db, { tenantId: row.tenantId, userId: null }, (tx) =>
					this.#remind(tx, row.tenantId, row.appointmentId, now),
				);
				handled++;
			} catch (error) {
				console.error(JSON.stringify({ event: 'mail.reminder_failed', errorType: (error as Error)?.name ?? 'Error' }));
			}
		}
		return handled;
	}

	async #remind(tx: Tx, tenantId: string, appointmentId: string, now: Date) {
		await this.#processReminder(tx, tenantId, appointmentId, now);
		await tx.deleteFrom('auth.appointmentReminders').where('appointmentId', '=', appointmentId).execute();
	}

	/** Checked again at sending: the party may have turned reminders off, the appointment may be cancelled. */
	async #processReminder(tx: Tx, tenantId: string, appointmentId: string, now: Date) {
		const row = await tx
			.selectFrom('appointments')
			.select([
				'id',
				'kind',
				'status',
				'startsAt as start',
				'arrivalWindow',
				'partyId',
				'remindedAt',
				'published',
				'bookingSource',
				'bookingApprovalStatus',
			])
			.where('id', '=', appointmentId)
			.forUpdate()
			.executeTakeFirst();
		const appointment = row ? mailedAppointment(row) : undefined;
		// A visit of a week not released yet may still move: it is not reminded.
		if (
			!appointment ||
			appointment.bookingApprovalStatus === 'pending' ||
			appointment.remindedAt ||
			(appointment.kind === 'spitex' && !appointment.published)
		)
			return;
		const start = appointment.start;
		const settings = await settingsOf(tx, tenantId);
		const party = await recipientOf(tx, appointment);
		if (!settings.reminder || !party || !mailable(appointment, party, settings) || new Date(start) <= now) return;
		await enqueueMail(tx, tenantId, await appointmentMail(tx, tenantId, 'reminder', { ...appointment, start }, party));
		await tx.updateTable('appointments').set({ remindedAt: now }).where('id', '=', appointmentId).execute();
	}
}

async function claimDue(db: Db, now: Date) {
	const lockUntil = new Date(now.getTime() + 5 * 60_000);
	const { rows } = await sql<{ appointmentId: string; tenantId: string }>`
		UPDATE auth.appointment_reminders SET locked_until = ${lockUntil}
		WHERE appointment_id IN (
			SELECT appointment_id FROM auth.appointment_reminders
			WHERE due_at <= ${now} AND (locked_until IS NULL OR locked_until < ${now})
			ORDER BY due_at LIMIT 50
			FOR UPDATE SKIP LOCKED
		)
		RETURNING appointment_id, tenant_id`.execute(db);
	return rows;
}
