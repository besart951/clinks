import { webLink } from '@clinks/contracts/public-links';
import type { Tx } from '@clinks/db/scope';
import { translate } from '../../i18n.ts';
import { enqueueMail } from '../mail/outbox.ts';
import { bookingStaff, notifyBookingStaff } from './notifications.ts';
import { type BookingOutcome, type Notice } from './outcome.ts';

export async function staffNotice(
	tx: Tx,
	origin: string,
	outcome: Pick<BookingOutcome, 'tenantId' | 'visits' | 'event'>,
	notice: Notice,
	replyTo: string | null,
	recipients: readonly string[],
) {
	const { tenantId, visits, event } = outcome;
	const { sender, locale, subject } = notice;
	const assigned = visits.flatMap((v) => (v.assigneeId ? [v.assigneeId] : []));
	const staff = await bookingStaff(tx, tenantId, assigned);
	const inbox = '/settings/booking?section=inbox';
	await notifyBookingStaff(
		tx,
		tenantId,
		'ui.ws.notification.booking_changed',
		staff.map((member) => ({
			userId: member.userId,
			href:
				event === 'pending' && (member.kind === 'administrator' || member.permissions.includes('booking.manage'))
					? inbox
					: '/calendar',
		})),
	);
	const practiceAddress = sender?.replyTo || sender?.address || replyTo;
	const practiceEmails = recipients.length
		? recipients
		: practiceAddress
			? [practiceAddress]
			: staff.filter((s) => s.kind === 'administrator' && s.notificationPreferences.email).map((s) => s.email);
	for (const address of new Set(practiceEmails))
		await enqueueMail(tx, tenantId, {
			kind: 'system',
			to: address,
			file: false,
			subject: translate(locale, 'ui.ws.notification.booking_changed'),
			content: {
				blocks: [
					{ kind: 'text', text: subject },
					{
						kind: 'button',
						label: translate(locale, event === 'pending' ? 'ui.ws.booking.open_inbox' : 'mail.booking.open_calendar'),
						href: webLink(origin, event === 'pending' ? inbox : '/calendar'),
					},
				],
			},
			sender,
		});
}
