import { type Tx } from '@clinks/db/scope';
import { appointmentMailText, appointmentWhen, type MailableParty } from '@clinks/domain/appointment-mail';
import { toContactable } from '@clinks/domain/party-contactable';
import { blocksFromText } from '@clinks/mail-layout/layout';
import { pickLocale, translate } from '../../i18n.ts';
import { defaultSender } from '../mail/senders.ts';
import { loadPartyAggregate } from '../parties/aggregate.ts';
import { bookingAddress } from './booking-address.ts';
import { type MailedAppointment } from './projection.ts';

type Recipient = MailableParty & {
	displayName: string;
	language: string | null;
};
export async function recipientOf(tx: Tx, appointment: MailedAppointment): Promise<Recipient | null> {
	const { partyId } = appointment;
	if (!partyId) return null;
	const aggregate = await loadPartyAggregate(tx, partyId);
	if (!aggregate) return null;
	const contactable = toContactable(aggregate, appointment.kind === 'spitex' ? 'care' : 'general');
	return {
		displayName: contactable.displayName,
		email: appointment.bookingSource === 'online' ? await bookingAddress(tx, appointment.id) : contactable.email,
		archived: aggregate.party.archived,
		reminders: aggregate.party.reminders,
		language: aggregate.party.language,
	};
}

/**
 * The mail itself: the workspace, date and time (or the arrival window) and the practice's address, in the
 * party's language. Never the title, service, notes or anything else that tells what the appointment is for.
 */
export async function appointmentMail(
	tx: Tx,
	tenantId: string,
	kind: 'confirmation' | 'reminder',
	appointment: MailedAppointment,
	party: Recipient,
) {
	const tenant = await tx
		.selectFrom('tenants')
		.select(['name', 'address', 'locale', 'timeZone', 'appointmentMail'])
		.where('id', '=', tenantId)
		.executeTakeFirstOrThrow();
	const locale = pickLocale(party.language || tenant.locale);
	const address = tenant.address;
	const { subject, text } = appointmentMailText((key, params) => translate(locale, key, params), kind, {
		name: party.displayName,
		tenant: tenant.name,
		when: appointmentWhen(appointment, tenant.timeZone || 'Europe/Zurich', locale),
		address: [`${address.street} ${address.houseNumber}`.trim(), `${address.zip} ${address.city}`.trim()]
			.filter(Boolean)
			.join(', '),
		text: tenant.appointmentMail?.text,
	});
	return {
		kind: 'appointment' as const,
		to: party.email ?? '',
		subject,
		content: { blocks: blocksFromText(text) },
		sender: await defaultSender(tx, 'business'),
		partyId: appointment.partyId,
	};
}
