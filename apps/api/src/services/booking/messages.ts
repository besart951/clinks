import type { Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import { buildAppointmentIcs } from '@clinks/domain/ics';
import { reminderDue } from '@clinks/domain/appointment-mail';
import { blocksFromText, type MailBlock } from '@clinks/mail-layout/layout';
import { translate, pickLocale } from '../../i18n.ts';
import type { Services } from '../context.ts';
import { addressOf } from '../../mailer.ts';
import { defaultSender } from '../mail-senders.ts';
import { enqueuePrivateMail } from '../private-mail.ts';
import { enqueueMail } from '../outbox.ts';
import { uuid } from '../../crypto.ts';
import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import type { Selectable } from 'kysely';
import type { Database } from '@clinks/db/schema';
import { settings } from './catalog.ts';

export type Visit = Selectable<Database['appointments']>;
export type Decision = 'confirmed' | 'pending' | 'cancelled' | 'declined' | 'rescheduled';
export async function sendCode(tx: Tx, services: Services, tenantId: string, email: string, code: string) {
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
export function visitSummary(row: Visit, cutoffHours: number, now: Date) {
	const cutoff = new Date(row.startsAt.valueOf() - cutoffHours * 3600000);
	return {
		appointmentId: row.id,
		startsAt: row.startsAt.toISOString(),
		endsAt: row.endsAt.toISOString(),
		assigneeId: row.assigneeId,
		status: row.status,
		cutoffAt: cutoff.toISOString(),
		canSelfManage: ['confirmed', 'planned'].includes(row.status) && now <= cutoff && row.startsAt > now,
	};
}
export async function sendOutcome(
	tx: Tx,
	services: Services,
	tenantId: string,
	visits: Visit[],
	event: Decision,
	email: string,
	link: string,
	contract: string | null = null,
	note = '',
) {
	if (!visits.length) return;
	const [tenant, config, sender] = await Promise.all([
		tx
			.selectFrom('tenants')
			.select(['name', 'locale', 'appointmentMail', 'invoiceSettings'])
			.where('id', '=', tenantId)
			.executeTakeFirstOrThrow(),
		settings(tx, tenantId),
		defaultSender(tx, 'business'),
	]);
	const locale = pickLocale(tenant.locale),
		subject = translate(locale, ('mail.booking.' + event) as `mail.booking.${Decision}`),
		now = services.now();
	const details = new Intl.DateTimeFormat(locale, { timeZone: 'Europe/Zurich', dateStyle: 'long', timeStyle: 'short' });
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
	const ids = visits.map((v) => v.id);
	await tx.deleteFrom('auth.appointmentReminders').where('appointmentId', 'in', ids).execute();
	if (!cancelled && event !== 'pending')
		for (const v of visits) {
			const due = reminderDue(v.startsAt.toISOString(), tenant.appointmentMail);
			if (due && due > now)
				await tx
					.insertInto('auth.appointmentReminders')
					.values({ appointmentId: v.id, tenantId, dueAt: due })
					.onConflict((c) => c.doNothing())
					.execute();
		}
	const assigned = visits.flatMap((v) => (v.assigneeId ? [v.assigneeId] : []));
	const staff = await tx
		.selectFrom('memberships as m')
		.innerJoin('roles as r', 'r.id', 'm.roleId')
		.innerJoin('users as u', 'u.id', 'm.userId')
		.select(['m.userId', 'u.email', 'u.notificationPreferences', 'r.kind', 'r.permissions'])
		.where('m.status', '=', 'active')
		.where('m.platformAccess', '=', false)
		.where((eb) =>
			eb.or([
				eb('r.kind', '=', 'administrator'),
				sql<boolean>`'booking.manage'=any(r.permissions)`,
				sql<boolean>`m.user_id = ANY(${assigned}::uuid[])`,
			]),
		)
		.execute();
	const inbox = '/settings/booking?section=inbox';
	if (staff.length)
		await tx
			.insertInto('notifications')
			.values(
				staff.map((member) => ({
					id: uuid(),
					userId: member.userId,
					tenantId,
					kind: 'appointment',
					isRead: false,
					message: JSON.stringify({ key: 'ui.ws.notification.booking_changed', params: {} }),
					href:
						event === 'pending' && (member.kind === 'administrator' || member.permissions.includes('booking.manage'))
							? inbox
							: '/calendar',
				})),
			)
			.execute();
	const practiceAddress = sender?.replyTo || sender?.address || tenant.invoiceSettings.replyTo;
	const practiceEmails = config.notifyEmails.length
		? config.notifyEmails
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
						href: webLink(services.config.WEB_ORIGIN, event === 'pending' ? inbox : '/calendar'),
					},
				],
			},
			sender,
		});
}
export function publicBookingLink(services: Services, config: { slug: string | null; publicToken: string }) {
	return webLink(services.config.WEB_ORIGIN, publicRoutes.booking(config.slug ?? config.publicToken));
}
