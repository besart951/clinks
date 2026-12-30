import type { Tx } from '@clinks/db/scope';
import type { AppointmentMailSettings } from '@clinks/domain/appointment-mail';
import { reminderDue } from '@clinks/domain/appointment-mail';
import { blocksFromText } from '@clinks/mail-layout/layout';
import { pickLocale, translate } from '../../i18n.ts';
import { bookingAddress } from '../appointments/booking-address.ts';
import type { Services, WithConfig, WithSecrets } from '../context.ts';
import { enqueuePrivateMail } from '../mail/private.ts';
import { defaultSender } from '../mail/senders.ts';
import { missing } from './booking-errors.ts';
import { settings } from './catalog.ts';
import { customerNotice } from './customer-notice.ts';
import { type BookingOutcome, type Decision } from './outcome.ts';
import { staffNotice } from './staff-notice.ts';

type Dependencies = Pick<Services, 'now'> & WithConfig<'MAIL_FROM' | 'WEB_ORIGIN'> & WithSecrets<'seal'>;

export async function sendCode(tx: Tx, services: WithSecrets<'seal'>, tenantId: string, email: string, code: string) {
	const tenant = await tx.selectFrom('tenants').select('locale').where('id', '=', tenantId).executeTakeFirstOrThrow();
	const locale = pickLocale(tenant.locale);
	await enqueuePrivateMail(tx, services, tenantId, {
		kind: 'system',
		to: email,
		file: false,
		subject: translate(locale, 'mail.booking.code_subject'),
		content: { blocks: blocksFromText(translate(locale, 'mail.booking.code_body', { code })) },
		sender: await defaultSender(tx, 'business'),
	});
}
async function updateReminders(
	tx: Tx,
	{ tenantId, visits, event }: BookingOutcome,
	settings: AppointmentMailSettings,
	now: Date,
) {
	const ids = visits.map((v) => v.id);
	await tx.deleteFrom('auth.appointmentReminders').where('appointmentId', 'in', ids).execute();
	if (event !== 'confirmed' && event !== 'rescheduled') return;
	const rows = visits.flatMap((visit) => {
		const dueAt = reminderDue(visit.startsAt.toISOString(), settings);
		return dueAt && dueAt > now ? [{ tenantId, appointmentId: visit.id, dueAt }] : [];
	});
	if (rows.length)
		await tx
			.insertInto('auth.appointmentReminders')
			.values(rows)
			.onConflict((c) => c.doNothing())
			.execute();
}

export async function sendOutcome(tx: Tx, services: Dependencies, outcome: BookingOutcome) {
	const { visits, event, tenantId } = outcome;
	if (!visits.length) return;
	const [tenant, config, sender] = await Promise.all([
		tx
			.selectFrom('tenants')
			.select(['name', 'locale', 'timeZone', 'appointmentMail', 'invoiceSettings'])
			.where('id', '=', tenantId)
			.executeTakeFirstOrThrow(),
		settings(tx, tenantId),
		defaultSender(tx, 'business'),
	]);
	const locale = pickLocale(tenant.locale),
		subject = translate(locale, ('mail.booking.' + event) as `mail.booking.${Decision}`),
		now = services.now();

	const notice = { sender, locale, subject };
	await customerNotice(tx, services, outcome, notice, tenant, now);
	await updateReminders(tx, outcome, tenant.appointmentMail, now);
	await staffNotice(
		tx,
		services.config.WEB_ORIGIN,
		outcome,
		notice,
		tenant.invoiceSettings.replyTo ?? null,
		config.notifyEmails,
	);
}

export async function recipient(tx: Tx, appointmentId: string) {
	const email = await bookingAddress(tx, appointmentId);
	if (!email) throw missing();
	return email;
}
