import { type Tx } from '@clinks/db/scope';
import { mailable, reminderDue } from '@clinks/domain/appointment-mail';
import type { Services } from '../context.ts';
import { enqueueMail } from '../mail/outbox.ts';
import { appointmentMail, recipientOf } from './messages.ts';
import { type MailedAppointment } from './projection.ts';
import { settingsOf } from './settings.ts';

/**
 * After an appointment is saved (sync) or deleted: a confirmation when it is new or moved, and its reminder queued
 * for when it is due. Moving clears an earlier reminder, so the new time is reminded again.
 */
export async function appointmentChanged(
	tx: Tx,
	services: Pick<Services, 'now'>,
	tenantId: string,
	before: MailedAppointment | null,
	after: MailedAppointment | null,
) {
	const id = after?.id ?? before?.id;
	if (!id) return;
	await tx.deleteFrom('auth.appointmentReminders').where('appointmentId', '=', id).execute();
	if (!after || after.bookingApprovalStatus === 'pending') return;
	const now = services.now();
	const moved = !before || new Date(before.start).getTime() !== new Date(after.start).getTime();
	if (moved && before?.remindedAt)
		await tx.updateTable('appointments').set({ remindedAt: null }).where('id', '=', id).execute();
	const settings = await settingsOf(tx, tenantId);
	const party = await recipientOf(tx, after);
	if (!party || !mailable(after, party, settings) || new Date(after.start) <= now) return;
	const due = reminderDue(after.start, settings);
	if (due && due > now && (moved || !after.remindedAt))
		await tx.insertInto('auth.appointmentReminders').values({ appointmentId: id, tenantId, dueAt: due }).execute();
	// Spitex plans are drafts until the week is released and change often: visits get reminders, no confirmations.
	if (moved && settings.confirmation && after.kind !== 'spitex')
		await enqueueMail(tx, tenantId, await appointmentMail(tx, tenantId, 'confirmation', after, party));
}
