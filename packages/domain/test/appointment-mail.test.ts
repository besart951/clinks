import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import {
	appointmentMailText,
	appointmentWhen,
	defaultAppointmentMail,
	mailable,
	reminderDue,
} from '../src/calendar/appointment-mail.ts';

const on = { ...defaultAppointmentMail, confirmation: true, reminder: true };
const lea = { email: 'lea@example.ch', archived: false, reminders: true };

describe('appointment mail', () => {
	it('mails only contacts with an address who want it, never for cancelled appointments', () => {
		const planned = { status: 'planned', kind: 'physio' } as const;
		assert.equal(mailable(planned, lea, on), true);
		assert.equal(mailable(planned, { ...lea, reminders: false }, on), false);
		assert.equal(mailable(planned, { ...lea, email: '' }, on), false);
		assert.equal(mailable(planned, null, on), false);
		assert.equal(mailable({ ...planned, status: 'cancelled' }, lea, on), false);
	});

	it('mails Spitex visits only when the workspace turned them on', () => {
		const visit = { status: 'planned', kind: 'spitex' } as const;
		assert.equal(mailable(visit, lea, on), false);
		assert.equal(mailable(visit, lea, { ...on, spitexVisits: true }), true);
	});

	it('is due the given hours before, across a change to summer time', () => {
		// Sunday 29 March 2026, 10:00 in Zurich (UTC+2 since 03:00 that night); 24 h before is 09:00 on Saturday.
		const due = reminderDue('2026-03-29T08:00:00.000Z', on)!;
		assert.equal(due.toISOString(), '2026-03-28T08:00:00.000Z');
		assert.equal(
			appointmentWhen({ start: due.toISOString(), arrivalWindow: null }, 'Europe/Zurich', 'de-CH').time,
			'09:00',
		);
		assert.equal(reminderDue('2026-03-29T08:00:00.000Z', { ...on, reminder: false }), null);
	});

	it('names date and time in the workspace’s zone, or the arrival window', () => {
		const when = appointmentWhen({ start: '2026-11-03T09:30:00.000Z', arrivalWindow: null }, 'Europe/Zurich', 'de-CH');
		assert.deepEqual(when, { date: 'Dienstag, 3. November 2026', time: '10:30', window: null });
		const visit = appointmentWhen(
			{ start: '2026-11-03T07:00:00.000Z', arrivalWindow: { from: '08:00', to: '10:00' } },
			'Europe/Zurich',
			'de-CH',
		);
		assert.deepEqual(visit.window, { from: '08:00', to: '10:00' });
		assert.equal(visit.time, null);
	});
});

describe('appointmentMailText', () => {
	const catalog: Record<string, string> = {
		'mail.appointment.reminder_subject': 'Erinnerung: {date}',
		'mail.appointment.reminder_body': 'Guten Tag {name}, {tenant}: {when}, {address}',
		'mail.appointment.when_time': '{date} um {time} Uhr',
		'mail.appointment.when_window': '{date} zwischen {from} und {to}',
		'mail.appointment.cancel': 'Absagen per Antwort.',
	};
	const translate = (key: string, params: Record<string, string>) =>
		(catalog[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => params[name] ?? '');

	it('writes the greeting, the own lines and how to cancel, in that order', () => {
		const mail = appointmentMailText(translate, 'reminder', {
			name: 'Erika',
			tenant: 'Praxis',
			when: { date: 'Do, 10.12.', time: '14:30', window: null },
			address: 'Bahnhofstrasse 1, 9000 St. Gallen',
			text: '  Parkplatz im Hof.  ',
		});
		assert.equal(mail.subject, 'Erinnerung: Do, 10.12.');
		assert.equal(
			mail.text,
			'Guten Tag Erika, Praxis: Do, 10.12. um 14:30 Uhr, Bahnhofstrasse 1, 9000 St. Gallen\n\nParkplatz im Hof.\n\nAbsagen per Antwort.',
		);
	});

	it('names the arrival window for a visit and leaves out empty own lines', () => {
		const mail = appointmentMailText(translate, 'reminder', {
			name: 'Erika',
			tenant: 'Spitex',
			when: { date: 'Fr', time: null, window: { from: '08:00', to: '10:00' } },
			address: '',
			text: ' ',
		});
		assert.equal(mail.text, 'Guten Tag Erika, Spitex: Fr zwischen 08:00 und 10:00, \n\nAbsagen per Antwort.');
	});
});
