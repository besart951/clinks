import type { Db } from '@clinks/db/client';
import { asTenantSystem, inScope, type Tx } from '@clinks/db/scope';
import {
	appointmentWhen,
	defaultAppointmentMail,
	mailable,
	reminderDue,
	type AppointmentMailSettings,
	type MailableParty,
} from '@clinks/domain/appointment-mail';
import { toContactable } from '@clinks/domain/party-contactable';
import type { AppointmentId, PartyId } from '@clinks/domain/ids';
import { appointmentKinds, appointmentStatuses, type Address, type Appointment } from '@clinks/domain/types';
import { blocksFromText } from '@clinks/mail-layout/layout';
import { sql } from 'kysely';
import { z } from 'zod';
import { pickLocale, translate } from '../i18n.ts';
import type { AccessClaims } from '../tokens.ts';
import { audit } from './audit.ts';
import type { Caller, Services } from './context.ts';
import { bookingAddress } from './booking/patient.ts';
import { defaultSender } from './mail-senders.ts';
import { enqueueMail } from './outbox.ts';
import { loadPartyAggregate } from './party-loader.ts';
import { withPermission } from './permissions.ts';

type MailedAppointment = Pick<
	Appointment,
	'id' | 'kind' | 'status' | 'start' | 'arrivalWindow' | 'partyId' | 'bookingSource' | 'bookingApprovalStatus'
> & {
	remindedAt?: string | null;
};
type Recipient = MailableParty & {
	displayName: string;
	language: string | null;
};

/** A mailed appointment from its row: kind and status are text columns, so only known values pass. */
function mailedAppointment(row: {
	id: string;
	kind: string;
	status: string;
	start: Date;
	arrivalWindow: Appointment['arrivalWindow'];
	partyId: string | null;
	remindedAt: Date | null;
	published: boolean;
	bookingSource: Appointment['bookingSource'];
	bookingApprovalStatus: NonNullable<Appointment['bookingApprovalStatus']> | null;
}): MailedAppointment & { published: boolean } {
	const kind = appointmentKinds.find((entry) => entry === row.kind);
	const status = appointmentStatuses.find((entry) => entry === row.status);
	if (!kind || !status) throw new Error(`Unknown appointment kind or status «${row.kind}/${row.status}»`);
	return {
		...row,
		id: row.id as AppointmentId,
		partyId: row.partyId as PartyId | null,
		kind,
		status,
		start: row.start.toISOString(),
		remindedAt: row.remindedAt?.toISOString() ?? null,
		// The column is null where the domain leaves the field out.
		bookingApprovalStatus: row.bookingApprovalStatus ?? undefined,
	};
}

/** The fields mail cares about, read from a synced appointment: unknown values never reach the mail. */
const mailedFields = z.object({
	kind: z.enum(appointmentKinds),
	status: z.enum(appointmentStatuses),
	start: z.string(),
	arrivalWindow: z
		.object({ from: z.string(), to: z.string() })
		.nullish()
		.transform((window) => window ?? null),
	partyId: z
		.string()
		.nullish()
		.transform((partyId) => (partyId ?? null) as PartyId | null),
	remindedAt: z.string().nullish(),
	bookingSource: z
		.enum(['online', 'internal'])
		.nullish()
		.transform((source) => source ?? undefined),
	bookingApprovalStatus: z
		.enum(['pending', 'approved', 'declined'])
		.nullish()
		.transform((status) => status ?? undefined),
});

/** A mailed appointment from the fields a sync write stored. */
export function mailedFromFields(id: string, fields: Record<string, unknown>): MailedAppointment {
	return { ...mailedFields.parse(fields), id: id as AppointmentId };
}

/**
 * After an appointment is saved (sync) or deleted: a confirmation when it is new or moved, and its reminder queued
 * for when it is due. Moving clears an earlier reminder, so the new time is reminded again.
 */
export async function appointmentChanged(
	tx: Tx,
	services: Services,
	tenantId: string,
	before: MailedAppointment | null,
	after: MailedAppointment | null,
) {
	const id = (after ?? before)!.id;
	await tx.deleteFrom('auth.appointmentReminders').where('appointmentId', '=', id).execute();
	if (!after || after.bookingApprovalStatus === 'pending') return;
	const now = services.now();
	const moved = !before || new Date(before.start).getTime() !== new Date(after.start).getTime();
	if (moved && before?.remindedAt)
		await tx.updateTable('appointments').set({ remindedAt: null }).where('id', '=', id).execute();
	const settings = await settingsOf(tx, tenantId);
	const party = await recipientOf(tx, after);
	if (!mailable(after, party, settings) || new Date(after.start) <= now) return;
	const due = reminderDue(after.start, settings);
	if (due && due > now && (moved || !after.remindedAt))
		await tx.insertInto('auth.appointmentReminders').values({ appointmentId: id, tenantId, dueAt: due }).execute();
	// Spitex plans are drafts until the week is released and change often: visits get reminders, no confirmations.
	if (moved && settings.confirmation && after.kind !== 'spitex')
		await enqueueMail(tx, tenantId, await appointmentMail(tx, tenantId, 'confirmation', after, party!));
}

/** Settings › E-Mail › Termine. Saving puts the reminders of upcoming appointments on the new schedule. */
export class AppointmentMailService {
	readonly #services: Services;
	constructor(services: Services) {
		this.#services = services;
	}

	get(claims: AccessClaims): Promise<AppointmentMailSettings> {
		return withPermission(this.#services.db, claims, 'settings.manage', (tx, scope) => settingsOf(tx, scope.tenantId));
	}

	save(claims: AccessClaims, input: AppointmentMailSettings, caller: Caller): Promise<void> {
		return withPermission(this.#services.db, claims, 'settings.manage', async (tx, scope) => {
			await tx
				.updateTable('tenants')
				.set((eb) => ({
					appointmentMail: JSON.stringify(input) as never,
					revision: eb('revision', '+', 1),
					updatedAt: this.#services.now(),
				}))
				.where('id', '=', scope.tenantId)
				.execute();
			await asTenantSystem(tx, { tenantId: scope.tenantId, userId: scope.userId }, () =>
				reschedule(tx, scope.tenantId, input, this.#services.now()),
			);
			await audit(
				tx,
				{ action: 'tenant.appointment_mail', actorId: scope.userId, tenantId: scope.tenantId, target: scope.tenantId },
				caller,
			);
		});
	}
}

/** Sends due reminders. Runs on the worker's timer and claims rows with SKIP LOCKED, like the campaign queue. */
export class AppointmentReminders {
	readonly #services: Services;
	constructor(services: Services) {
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
		if (!settings.reminder || !mailable(appointment, party, settings) || new Date(start) <= now) return;
		await enqueueMail(tx, tenantId, await appointmentMail(tx, tenantId, 'reminder', { ...appointment, start }, party!));
		await tx.updateTable('appointments').set({ remindedAt: now }).where('id', '=', appointmentId).execute();
	}
}

/** The reminders of upcoming appointments after the settings changed: off removes them, new hours move them. */
async function reschedule(tx: Tx, tenantId: string, settings: AppointmentMailSettings, now: Date) {
	await tx.deleteFrom('auth.appointmentReminders').where('tenantId', '=', tenantId).execute();
	if (!settings.reminder) return;
	const hours = sql`make_interval(hours => ${settings.hoursBefore})`;
	await tx
		.insertInto('auth.appointmentReminders')
		.columns(['appointmentId', 'tenantId', 'dueAt'])
		.expression((eb) =>
			eb
				.selectFrom('appointments')
				.select(['id', 'tenantId', sql<Date>`starts_at - ${hours}`.as('dueAt')])
				.where('partyId', 'is not', null)
				.where('status', '!=', 'cancelled')
				.where(sql<boolean>`booking_approval_status is distinct from 'pending'`)
				.where('remindedAt', 'is', null)
				.where(sql<boolean>`starts_at - ${hours} > ${now}`),
		)
		.execute();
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

async function settingsOf(tx: Tx, tenantId: string): Promise<AppointmentMailSettings> {
	const tenant = await tx
		.selectFrom('tenants')
		.select('appointmentMail')
		.where('id', '=', tenantId)
		.executeTakeFirstOrThrow();
	return { ...defaultAppointmentMail, ...(tenant.appointmentMail as Partial<AppointmentMailSettings> | null) };
}

async function recipientOf(tx: Tx, appointment: MailedAppointment): Promise<Recipient | null> {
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
async function appointmentMail(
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
	const when = appointmentWhen(appointment, tenant.timeZone || 'Europe/Zurich', locale);
	const address = tenant.address as Address;
	const params = {
		name: party.displayName,
		tenant: tenant.name,
		date: when.date,
		when: when.window
			? translate(locale, 'mail.appointment.when_window', { date: when.date, ...when.window })
			: translate(locale, 'mail.appointment.when_time', { date: when.date, time: when.time! }),
		address: [`${address.street} ${address.houseNumber}`.trim(), `${address.zip} ${address.city}`.trim()]
			.filter(Boolean)
			.join(', '),
	};
	const own = (tenant.appointmentMail as Partial<AppointmentMailSettings> | null)?.text?.trim();
	const text = [
		translate(locale, `mail.appointment.${kind}_body`, params),
		own,
		translate(locale, 'mail.appointment.cancel'),
	]
		.filter(Boolean)
		.join('\n\n');
	return {
		kind: 'appointment' as const,
		to: party.email ?? '',
		subject: translate(locale, `mail.appointment.${kind}_subject`, params),
		content: { blocks: blocksFromText(text) },
		sender: await defaultSender(tx, 'business'),
		partyId: appointment.partyId,
	};
}
