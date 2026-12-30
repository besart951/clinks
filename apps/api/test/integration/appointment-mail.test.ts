import assert from 'node:assert/strict';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { uuid } from '../../src/crypto.ts';
import { personPartyOps } from './fixtures.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
let admin: Awaited<ReturnType<Api['administrator']>>;
const lea = uuid();
const away = uuid();
const settings = {
	confirmation: true,
	reminder: true,
	hoursBefore: 24,
	text: 'Bitte Badetuch mitnehmen.',
	spitexVisits: false,
};

beforeAll(async () => {
	api = await startApi();
	admin = await api.administrator('termine@example.ch', 'Praxis Termin');
	await call('POST', '/tenant/settings', {
		address: { street: 'Seeweg', houseNumber: '5', zip: '2502', city: 'Biel/Bienne' },
	});
	await write([
		...personPartyOps({ id: lea }).ops,
		...personPartyOps({ id: away, email: 'keine@example.ch', reminders: false }).ops,
	]);
	assert.equal((await call('POST', '/mail/appointment-settings', settings)).status, 204);
});
afterAll(async () => {
	await api?.stop();
});
beforeEach(() => {
	api.clock.offset = 0;
});

const call = (method: string, path: string, body?: unknown) =>
	admin.browser.call(method, path, { token: admin.token, body });
const write = (ops: unknown[]) =>
	call('POST', '/sync/write', { ops }).then((response) => {
		assert.equal(response.status, 200, JSON.stringify(response.body));
	});
const inDays = (days: number, hour = 9) => {
	const date = new Date(Date.now() + days * 86_400_000);
	date.setUTCHours(hour, 30, 0, 0);
	return date.toISOString();
};
const appointment = (partyId: string, start: string, overrides: Record<string, unknown> = {}) => ({
	title: 'Physiotherapie Rücken',
	kind: 'physio',
	status: 'planned',
	party_id: partyId,
	assignee_id: null,
	starts_at: start,
	ends_at: new Date(Date.parse(start) + 30 * 60_000).toISOString(),
	location: '',
	notes: 'Diagnose: Lumbago',
	service: 'general',
	...overrides,
});
/** The worker's round: due reminders into the outbox, then out. */
const remind = async () => {
	await api.appointmentReminders.dispatch();
	await api.mailWorker.drain();
};
const mailsTo = (address: string) => api.mailer.sent.filter((mail) => mail.to === address);
const reminderOf = (id: string) =>
	api.owner.selectFrom('auth.appointmentReminders').selectAll().where('appointmentId', '=', id).executeTakeFirst();

describe('appointment mail', () => {
	it('imports appointments silently, then sends a confirmation on a real move and retracts the reminder on delete', async () => {
		const id = uuid();
		const before = mailsTo('lea@example.ch').length;
		const ops = [{ op: 'PUT', table: 'appointments', id, data: appointment(lea, inDays(34)) }];
		const response = await call('POST', '/sync/import', { ops });
		assert.equal(response.status, 200, JSON.stringify(response.body));
		assert.equal(mailsTo('lea@example.ch').length, before);
		assert.equal(await reminderOf(id), undefined);
		await write([{ op: 'PATCH', table: 'appointments', id, data: { starts_at: inDays(35), ends_at: inDays(35, 10) } }]);
		assert.equal(mailsTo('lea@example.ch').length, before + 1);
		assert.ok(await reminderOf(id));
		await write([{ op: 'DELETE', table: 'appointments', id }]);
		assert.equal(await reminderOf(id), undefined);
	});
	it('confirms a new appointment with date, time and address only — never what it is for', async () => {
		// Far ahead, so its reminder never falls due in the other tests' shifted clock.
		const id = uuid();
		const before = mailsTo('lea@example.ch').length;
		await write([{ op: 'PUT', table: 'appointments', id, data: appointment(lea, '2036-12-09T09:30:00.000Z') }]);
		const mail = mailsTo('lea@example.ch').at(-1)!;
		assert.equal(mailsTo('lea@example.ch').length, before + 1);
		assert.equal(mail.subject, 'Terminbestätigung: Dienstag, 9. Dezember 2036');
		assert.match(mail.text, /Dienstag, 9\. Dezember 2036 um 10:30 Uhr\nSeeweg 5, 2502 Biel\/Bienne/);
		assert.match(mail.text, /Bitte Badetuch mitnehmen\./);
		assert.match(mail.text, /Antworten Sie einfach auf diese Mail/);
		assert.doesNotMatch(`${mail.subject} ${mail.text} ${mail.html}`, /Physiotherapie|Rücken|Lumbago|general/);
		const due = (await reminderOf(id))!.dueAt;
		assert.equal(due.toISOString(), '2036-12-08T09:30:00.000Z');
	});

	it('confirms again when moved, and queues the reminder for the new time', async () => {
		const id = uuid();
		await write([{ op: 'PUT', table: 'appointments', id, data: appointment(lea, inDays(5)) }]);
		const sent = mailsTo('lea@example.ch').length;
		await write([{ op: 'PATCH', table: 'appointments', id, data: { notes: 'Nur eine Notiz' } }]);
		assert.equal(mailsTo('lea@example.ch').length, sent, 'no mail for other changes');
		const moved = inDays(6);
		await write([{ op: 'PATCH', table: 'appointments', id, data: { starts_at: moved, ends_at: inDays(6, 10) } }]);
		assert.equal(mailsTo('lea@example.ch').length, sent + 1);
		assert.equal((await reminderOf(id))!.dueAt.getTime(), Date.parse(moved) - 24 * 3_600_000);
	});

	it('reminds once when due; a move clears it so the new time is reminded again', async () => {
		const id = uuid();
		const start = inDays(3);
		await write([{ op: 'PUT', table: 'appointments', id, data: appointment(lea, start) }]);
		api.clock.offset = Date.parse(start) - Date.now() - 23 * 3_600_000;
		const before = mailsTo('lea@example.ch').length;
		await remind();
		const reminder = mailsTo('lea@example.ch').at(-1)!;
		assert.equal(mailsTo('lea@example.ch').length, before + 1);
		assert.match(reminder.subject, /^Erinnerung: Ihr Termin am /);
		assert.doesNotMatch(reminder.text, /Physiotherapie|Lumbago/);
		const row = await api.owner
			.selectFrom('appointments')
			.select('remindedAt')
			.where('id', '=', id)
			.executeTakeFirstOrThrow();
		assert.ok(row.remindedAt);
		await remind();
		assert.equal(mailsTo('lea@example.ch').length, before + 1, 'only once');

		api.clock.offset = 0; // the access token would have expired in two days
		await write([{ op: 'PATCH', table: 'appointments', id, data: { starts_at: inDays(4), ends_at: inDays(4, 10) } }]);
		const cleared = await api.owner
			.selectFrom('appointments')
			.select('remindedAt')
			.where('id', '=', id)
			.executeTakeFirstOrThrow();
		assert.equal(cleared.remindedAt, null);
		assert.ok(await reminderOf(id));
	});

	it('skips cancelled appointments and contacts who do not want reminders', async () => {
		const cancelled = uuid();
		const optedOut = uuid();
		const before = api.mailer.sent.length;
		await write([
			{ op: 'PUT', table: 'appointments', id: optedOut, data: appointment(away, inDays(5)) },
			{ op: 'PUT', table: 'appointments', id: cancelled, data: appointment(lea, inDays(5, 11)) },
		]);
		assert.equal(mailsTo('keine@example.ch').length, 0);
		assert.equal(await reminderOf(optedOut), undefined);
		await write([{ op: 'PATCH', table: 'appointments', id: cancelled, data: { status: 'cancelled' } }]);
		assert.equal(await reminderOf(cancelled), undefined);
		assert.equal(api.mailer.sent.length, before + 1, 'only the confirmation before it was cancelled');
	});

	it('mails Spitex visits only when turned on: reminders with the arrival window, once the week is released', async () => {
		const visit = uuid();
		const start = inDays(3, 7);
		const data = appointment(lea, start, {
			kind: 'spitex',
			service: 'basic_care',
			arrival_window: '{"from":"08:00","to":"10:00"}',
		});
		await write([{ op: 'PUT', table: 'appointments', id: visit, data }]);
		assert.equal(await reminderOf(visit), undefined, 'off by default');

		await call('POST', '/mail/appointment-settings', { ...settings, spitexVisits: true });
		const before = mailsTo('lea@example.ch').length;
		const second = uuid();
		await write([{ op: 'PUT', table: 'appointments', id: second, data }]);
		assert.equal(mailsTo('lea@example.ch').length, before, 'no confirmation for visits');
		assert.ok(await reminderOf(visit), 'the settings put upcoming visits on the schedule');

		api.clock.offset = Date.parse(start) - Date.now() - 23 * 3_600_000;
		await remind();
		assert.equal(mailsTo('lea@example.ch').length, before, 'the week is not released yet');
		// The planner releases the week (Monday in Zurich); the reminder is queued again by the next save.
		api.clock.offset = 0;
		const local = new Date(new Date(start).toLocaleString('en-US', { timeZone: 'Europe/Zurich' }));
		local.setDate(local.getDate() - ((local.getDay() + 6) % 7));
		const weekStart = `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}-${String(local.getDate()).padStart(2, '0')}`;
		const me = (await call('GET', '/me')).body.user.id;
		await write([
			{ op: 'PUT', table: 'spitex_week_releases', id: uuid(), data: { week_start: weekStart, released_by: me } },
		]);
		await write([{ op: 'PATCH', table: 'appointments', id: second, data: { location: 'Hauseingang links' } }]);
		api.clock.offset = Date.parse(start) - Date.now() - 23 * 3_600_000;
		await remind();
		const reminder = mailsTo('lea@example.ch').at(-1)!;
		assert.match(reminder.text, /Ankunft zwischen 08:00 und 10:00 Uhr/);
		assert.doesNotMatch(reminder.text, /Grundpflege|basic_care|Physiotherapie/);
	});

	it('removes the reminders when they are turned off', async () => {
		const id = uuid();
		await write([{ op: 'PUT', table: 'appointments', id, data: appointment(lea, inDays(8)) }]);
		assert.ok(await reminderOf(id));
		await call('POST', '/mail/appointment-settings', { ...settings, reminder: false });
		assert.equal(await reminderOf(id), undefined);
		assert.deepEqual((await call('GET', '/mail/appointment-settings')).body, { ...settings, reminder: false });
	});

	it('uses only the active tenant’s settings and name when the caller belongs to multiple tenants', async () => {
		const multi = await api.administrator('multi-a@example.ch', 'Praxis Alpha');
		const second = await multi.browser.call('POST', '/tenants', {
			token: multi.token,
			body: { name: 'Praxis Beta', industry: 'physio', modules: ['finance', 'planner', 'mail', 'physio'] },
		});
		assert.equal(second.status, 201);
		const betaToken = (
			await multi.browser.call('POST', '/me/tenant', {
				token: multi.token,
				body: { tenantId: second.body.tenantId },
			})
		).body.accessToken as string;
		await multi.browser.call('POST', '/mail/appointment-settings', {
			token: betaToken,
			body: { ...settings, confirmation: true, reminder: true, text: 'BETA-ONLY-TEXT' },
		});

		const alphaToken = (
			await multi.browser.call('POST', '/me/tenant', {
				token: multi.token,
				body: { tenantId: multi.tenantId },
			})
		).body.accessToken as string;
		await multi.browser.call('POST', '/mail/appointment-settings', {
			token: alphaToken,
			body: { ...settings, confirmation: true, reminder: false, text: 'ALPHA-ONLY-TEXT' },
		});
		const partyId = uuid();
		const apptId = uuid();
		await multi.browser.call('POST', '/sync/write', {
			token: alphaToken,
			body: {
				ops: [
					...personPartyOps({ id: partyId, email: 'alpha-lea@example.ch' }).ops,
					{ op: 'PUT', table: 'appointments', id: apptId, data: appointment(partyId, inDays(4)) },
				],
			},
		});
		const mail = api.mailer.last('alpha-lea@example.ch');
		assert.match(mail.text, /Praxis Alpha/);
		assert.match(mail.text, /ALPHA-ONLY-TEXT/);
		assert.doesNotMatch(mail.text, /Praxis Beta|BETA-ONLY-TEXT/);
	});

	it('keeps leased reminders in the queue and re-claims them after lease expiry when handling fails', async () => {
		await call('POST', '/mail/appointment-settings', settings);
		const partyId = uuid();
		await write(personPartyOps({ id: partyId, email: 'lease-lea@example.ch' }).ops);
		const start = inDays(4);
		const id = uuid();
		await write([{ op: 'PUT', table: 'appointments', id, data: appointment(partyId, start) }]);
		const before = mailsTo('lease-lea@example.ch').length;
		// Simulate another worker holding a 5-minute lease while the reminder is due.
		api.clock.offset = Date.parse(start) - Date.now() - 23 * 3_600_000;
		const futureLock = new Date(Date.now() + api.clock.offset + 5 * 60_000);
		await api.owner
			.updateTable('auth.appointmentReminders')
			.set({ lockedUntil: futureLock })
			.where('appointmentId', '=', id)
			.execute();
		await remind();
		assert.equal(mailsTo('lease-lea@example.ch').length, before, 'active lease prevents double-claim');
		assert.ok(await reminderOf(id), 'leased row stays in queue');

		// Once the lease expires, dispatch claims and completes it.
		api.clock.offset += 6 * 60_000;
		await remind();
		assert.equal(mailsTo('lease-lea@example.ch').length, before + 1);
		assert.equal(await reminderOf(id), undefined);
	});

	it('queues reminders for generated spitex visit needs and reschedules when managed without calendar permission', async () => {
		const startDate = new Date(Date.now() + 4 * 86_400_000);
		const isoDay = startDate.toISOString().slice(0, 10);
		const dow = ((startDate.getUTCDay() + 6) % 7) + 1;
		await write([
			{
				op: 'PUT',
				table: 'spitex_visit_needs',
				id: uuid(),
				data: {
					party_id: lea,
					title: 'Bedarf Reminder',
					notes: '',
					starts_on: isoDay,
					ends_on: isoDay,
					weekdays: JSON.stringify([dow]),
					start_time: '09:00',
					duration_minutes: 30,
				},
			},
		]);
		assert.equal((await call('POST', '/mail/appointment-settings', { ...settings, spitexVisits: true })).status, 204);

		const needId = uuid();
		await write([
			{
				op: 'PUT',
				table: 'spitex_visit_needs',
				id: needId,
				data: {
					party_id: lea,
					title: 'Bedarf Aktiv',
					notes: '',
					starts_on: isoDay,
					ends_on: isoDay,
					weekdays: JSON.stringify([dow]),
					start_time: '11:00',
					duration_minutes: 30,
				},
			},
		]);
		const generated = await api.owner.selectFrom('appointments').select('id').where('seriesId', '=', needId).execute();
		assert.equal(generated.length, 1);
		assert.ok(await reminderOf(String(generated[0].id)), 'new recurring spitex visit queued a reminder');

		// A settings manager without calendar.read/spitex.read still reschedules all tenant reminders cleanly.
		const manager = await api.signedUp('settings-no-cal@example.ch');
		const mgrRoleId = uuid();
		await api.owner
			.insertInto('roles')
			.values({
				id: mgrRoleId,
				tenantId: admin.tenantId,
				kind: 'custom',
				name: 'SettingsOnly',
				permissions: ['settings.manage'],
			})
			.execute();
		const mgrUserId = (
			await api.owner
				.selectFrom('users')
				.select('id')
				.where('email', '=', 'settings-no-cal@example.ch')
				.executeTakeFirstOrThrow()
		).id;
		await api.owner
			.insertInto('memberships')
			.values({ id: uuid(), tenantId: admin.tenantId, userId: mgrUserId, roleId: mgrRoleId })
			.execute();
		const switched = await manager.browser.call('POST', '/me/tenant', {
			token: manager.token,
			body: { tenantId: admin.tenantId },
		});
		assert.equal(switched.status, 200);
		assert.equal(
			(
				await manager.browser.call('POST', '/mail/appointment-settings', {
					token: switched.body.accessToken as string,
					body: { ...settings, spitexVisits: true, hoursBefore: 12 },
				})
			).status,
			204,
		);
		const updatedReminder = await reminderOf(String(generated[0].id));
		assert.ok(updatedReminder);
	});
});
