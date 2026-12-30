import type { Database } from '@clinks/db/schema';
import type { Tx } from '@clinks/db/scope';
import { buildAppointmentIcs } from '@clinks/domain/ics';
import { type MailBlock } from '@clinks/mail-layout/layout';
import type { Selectable } from 'kysely';
import { translate } from '../../i18n.ts';
import type { WithConfig, WithSecrets } from '../context.ts';
import { enqueuePrivateMail } from '../mail/private.ts';
import { addressOf } from '../ports/mail.ts';
import { type BookingOutcome, type Notice } from './outcome.ts';

export async function customerNotice(
	tx: Tx,
	services: WithSecrets<'seal'> & WithConfig<'MAIL_FROM'>,
	outcome: BookingOutcome,
	notice: Notice,
	tenant: Pick<Selectable<Database['tenants']>, 'name' | 'timeZone'>,
	now: Date,
) {
	const { tenantId, visits, email, link, event, contract, note } = outcome;
	const { sender, locale, subject } = notice;
	const details = new Intl.DateTimeFormat(locale, {
		timeZone: tenant.timeZone || 'Europe/Zurich',
		dateStyle: 'long',
		timeStyle: 'short',
	});
	const blocks: MailBlock[] = [
		{ kind: 'text', text: subject },
		{ kind: 'text', text: visits.map((v) => details.format(v.startsAt)).join('\n') },
	];
	if (note) blocks.push({ kind: 'text', text: note });
	blocks.push({
		kind: 'button',
		label: translate(locale, event === 'declined' ? 'mail.booking.book' : 'mail.booking.manage'),
		href: link,
	});
	if (contract) blocks.push({ kind: 'button', label: translate(locale, 'mail.booking.contract'), href: contract });
	const cancelled = event === 'cancelled' || event === 'declined',
		method = cancelled ? 'CANCEL' : 'REQUEST';
	const calendar = buildAppointmentIcs(
		visits.map((v) => ({
			id: v.id,
			startsAt: v.startsAt.toISOString(),
			endsAt: v.endsAt.toISOString(),
			title: tenant.name,
			sequence: v.revision,
			tentative: event === 'pending',
		})),
		method,
		now.toISOString(),
		sender?.address ?? (services.config.MAIL_FROM ? addressOf(services.config.MAIL_FROM) : undefined),
		email,
	);
	await enqueuePrivateMail(
		tx,
		services,
		tenantId,
		{ kind: 'system', to: email, subject, content: { blocks }, sender, file: false },
		{
			displaySubject: translate(locale, 'ui.ws.notification.booking_changed'),
			inlineAttachments: [
				{
					filename: 'termin.ics',
					contentType: 'text/calendar; charset=utf-8; method=' + method,
					base64: Buffer.from(calendar).toString('base64'),
				},
			],
		},
	);
}
