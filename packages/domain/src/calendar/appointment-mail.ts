import type { Appointment } from './appointments.ts';

/** Minimal recipient projection required by `mailable`. */
export type MailableParty = {
	email: string | null;
	archived: boolean;
	reminders?: boolean | null;
};

/** Settings › E-Mail › Termine. Everything is off until the workspace turns it on. */
export interface AppointmentMailSettings {
	/** A confirmation when an appointment is made or moved. */
	confirmation: boolean;
	/** A reminder `hoursBefore` the start. */
	reminder: boolean;
	hoursBefore: number;
	/** The workspace's own lines, e.g. where to park or what to bring. */
	text: string;
	/** Spitex visits too: only for clients whose «Erinnerungen» are on, with the arrival window instead of a time. */
	spitexVisits: boolean;
}

export const defaultAppointmentMail: AppointmentMailSettings = {
	confirmation: false,
	reminder: false,
	hoursBefore: 24,
	text: '',
	spitexVisits: false,
};

/** Whether this appointment gets mails at all: a party with an email address who wants them, not cancelled. */
export function mailable(
	appointment: Pick<Appointment, 'status' | 'kind'>,
	party: MailableParty | null,
	settings: AppointmentMailSettings,
): boolean {
	if (!party?.email || party.archived || party.reminders === false) return false;
	if (appointment.status === 'cancelled') return false;
	return appointment.kind !== 'spitex' || settings.spitexVisits;
}

/** When the reminder is due (absolute hours, so a DST change in between does not shift it), or null. */
export function reminderDue(start: string, settings: AppointmentMailSettings): Date | null {
	if (!settings.reminder) return null;
	return new Date(new Date(start).getTime() - settings.hoursBefore * 3_600_000);
}

/**
 * Date and time for the mail, in the workspace's time zone: «Dienstag, 3. März 2026» and «10:30», or for a Spitex
 * visit the arrival window «zwischen 08:00 und 10:00» (the window's times are local already).
 */
export function appointmentWhen(
	appointment: Pick<Appointment, 'start' | 'arrivalWindow'>,
	timeZone: string,
	locale: string,
): { date: string; time: string | null; window: { from: string; to: string } | null } {
	const start = new Date(appointment.start);
	const date = new Intl.DateTimeFormat(locale, {
		weekday: 'long',
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone,
	}).format(start);
	if (appointment.arrivalWindow) return { date, time: null, window: appointment.arrivalWindow };
	const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hour12: false, timeZone }).format(
		start,
	);
	return { date, time, window: null };
}

export type AppointmentMailKind = 'confirmation' | 'reminder';

const mailKeys = {
	confirmation: { subject: 'mail.appointment.confirmation_subject', body: 'mail.appointment.confirmation_body' },
	reminder: { subject: 'mail.appointment.reminder_subject', body: 'mail.appointment.reminder_body' },
} as const satisfies Record<AppointmentMailKind, { subject: string; body: string }>;

/** The catalog keys an appointment mail is written from. */
export type AppointmentMailKey =
	| (typeof mailKeys)[AppointmentMailKind][keyof (typeof mailKeys)[AppointmentMailKind]]
	| 'mail.appointment.when_window'
	| 'mail.appointment.when_time'
	| 'mail.appointment.cancel';

/** Looks up a mail text; the API passes its server-side translator, the web app its catalog. */
export type MailTranslate = (key: AppointmentMailKey, params: Record<string, string>) => string;

/**
 * Subject and text of an appointment mail: the greeting with date and address, the workspace's own lines, and how
 * to cancel. The API sends it; the settings page shows the same mail as a preview.
 */
export function appointmentMailText(
	translate: MailTranslate,
	kind: AppointmentMailKind,
	mail: { name: string; tenant: string; when: ReturnType<typeof appointmentWhen>; address: string; text?: string },
): { subject: string; text: string } {
	const { when } = mail;
	const params = {
		name: mail.name,
		tenant: mail.tenant,
		date: when.date,
		when: when.window
			? translate('mail.appointment.when_window', { date: when.date, ...when.window })
			: translate('mail.appointment.when_time', { date: when.date, time: when.time ?? '' }),
		address: mail.address,
	};
	const text = [translate(mailKeys[kind].body, params), mail.text?.trim(), translate('mail.appointment.cancel', {})]
		.filter(Boolean)
		.join('\n\n');
	return { subject: translate(mailKeys[kind].subject, params), text };
}
