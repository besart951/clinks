import { bookingPatient } from '../../src/services/booking/patient.ts';
import { duringChange } from './concurrent-write.ts';
import { afterAll, beforeAll, describe, it, expect } from 'vitest';
import { inScope } from '@clinks/db/scope';
import { shiftDate } from '@clinks/domain/swiss-holidays';
import { zurichDate } from '@clinks/domain/availability';
import type { BookingSettingsInput, HoldInput } from '@clinks/contracts/booking';
import { personPartyOps } from './fixtures.ts';
import { uuid } from '../../src/crypto.ts';
import { startApi, type Api } from './harness.ts';

let api: Api,
	admin: Awaited<ReturnType<Api['administrator']>>,
	typeId: string,
	staffId: string,
	config: BookingSettingsInput;
const path = '/public/booking/test-praxis';
const day = (n: number) => shiftDate(zurichDate(Date.now()), n);
const call = (method: string, path: string, body?: unknown, token?: string) =>
	api.client().call(method, path, { body, token });
async function available(date: string) {
	const r = await call('GET', path + '/availability?typeId=' + typeId + '&month=' + date.slice(0, 7));
	expect(r.status, r.body?.error?.message).toBe(200);
	return r.body.days.find((d: { date: string }) => d.date === date).slots as { assigneeId: string; startsAt: string }[];
}
function hold(slot: { assigneeId: string; startsAt: string }, email: string, change: Partial<HoldInput> = {}) {
	return call('POST', path + '/holds', {
		typeId,
		slots: [{ assigneeId: slot.assigneeId, startsAt: slot.startsAt }],
		firstName: 'Lea',
		lastName: 'Test',
		email,
		phone: '079 123 45 67',
		address: { street: 'Weg', houseNumber: '1', zip: '8000', city: 'Zürich' },
		privacyAccepted: true,
		cancellationPolicyAccepted: true,
		...change,
	});
}
const confirm = (id: string, email: string) =>
	call('POST', path + '/holds/' + id + '/confirm', { code: api.codeIn(email) });
async function setSettings(changes: Partial<BookingSettingsInput>) {
	const { publicToken: _token, ...s } = (await call('GET', '/booking/settings', undefined, admin.token)).body;
	const r = await call('PUT', '/booking/settings', { ...s, ...changes }, admin.token);
	expect(r.status).toBe(200);
}
beforeAll(async () => {
	api = await startApi();
	admin = await api.administrator('practice@example.ch', 'Booking Test');
	const { publicToken: _token, ...s } = (await call('GET', '/booking/settings', undefined, admin.token)).body;
	config = {
		...s,
		enabled: true,
		minNoticeMinutes: 0,
		autoBlockCantonHolidays: false,
		slug: 'test-praxis',
		publicPhone: '+41 44 000 00 00',
	};
	const save = await call('PUT', '/booking/settings', config, admin.token);
	expect(save.status, JSON.stringify(save.body)).toBe(200);
	const staff = await call('GET', '/booking/therapists', undefined, admin.token);
	staffId = staff.body[0].userId;
	const seed = await call('POST', '/booking/types/seed-physio', undefined, admin.token);
	expect(seed.status, JSON.stringify(seed.body)).toBe(200);
	expect(seed.body).toHaveLength(4);
	expect(seed.body[3]).toMatchObject({ allowSeries: true, maxSeriesCount: 6, service: 'general' });
	expect((await call('POST', '/booking/types/seed-physio', undefined, admin.token)).body).toEqual(seed.body);
	typeId = seed.body[0].id;
	const { id: _id, archived: _archive, ...kind } = seed.body[0];
	const update = await call('PATCH', '/booking/types/' + typeId, { ...kind, bufferAfterMinutes: 15 }, admin.token);
	expect(update.status, JSON.stringify(update.body)).toBe(200);
	const week = await call(
		'PUT',
		'/booking/availability/me',
		{
			rules: Array.from({ length: 7 }, (_, i) => ({
				weekday: i + 1,
				startMinute: 480,
				endMinute: 1080,
				validFrom: null,
				validUntil: null,
				bookableOnline: true,
			})),
		},
		admin.token,
	);
	expect(week.status, JSON.stringify(week.body)).toBe(200);
});
afterAll(async () => {
	await api?.stop();
});
describe('online booking', () => {
	it('keeps unbooked or unknown routes private and managers scoped', async () => {
		expect((await call('GET', '/public/booking/does-not-exist')).status).toBe(404);
		const publicView = await call('GET', path);
		expect(publicView.status, JSON.stringify(publicView.body)).toBe(200);
		expect(publicView.body.practice.phone).toBe(config.publicPhone);
		expect(JSON.stringify(publicView.body)).not.toContain('@example.ch');
		const user = await api.member(admin, 'ordinary@example.ch', ['calendar.read']);
		expect((await call('GET', '/booking/settings', undefined, user.token)).status).toBe(403);
	});
	it('rechecks an existing hold against approved leave and frees cancelled days', async () => {
		// Reserve days 21–27 for leave. The Wednesday changes with the day the suite runs.
		const date = Array.from({ length: 7 }, (_, i) => day(21 + i)).find((d) => new Date(d).getUTCDay() === 3)!;
		const slots = await available(date);
		const email = 'vacation-hold@example.ch';
		const held = await hold(slots[0], email);
		expect(held.status).toBe(201);
		const input = { userId: staffId, startsOn: date, endsOn: date, startsPm: false, endsAm: false, note: '' };
		expect(
			(await call('POST', '/time/vacations', { action: 'direct', input, confirm: false }, admin.token)).body.saved,
		).toBe(true);
		expect(await available(date)).toHaveLength(0);
		expect((await confirm(held.body.holdId, email)).status).toBe(409);
		const row = await inScope(api.db, { tenantId: admin.tenantId, userId: staffId }, (tx) =>
			tx
				.selectFrom('vacation_requests')
				.select(['id', 'revision'])
				.where('startsOn', '=', date)
				.executeTakeFirstOrThrow(),
		);
		expect(
			(await call('POST', '/time/vacations', { ...row, action: 'cancel', reason: 'Moved' }, admin.token)).body.saved,
		).toBe(true);
		const remaining = await available(date);
		expect(remaining.length).toBeGreaterThan(0);
		const second = 'vacation-confirmed@example.ch';
		const booking = await hold(remaining.at(-1)!, second);
		expect((await confirm(booking.body.holdId, second)).status).toBe(200);
		const command = { action: 'direct', input, confirm: false };
		expect((await call('POST', '/time/vacations', command, admin.token)).body).toEqual({ conflicts: 1, saved: false });
		expect((await available(date)).length).toBeGreaterThan(0);
		expect((await call('POST', '/time/vacations', { ...command, confirm: true }, admin.token)).body.saved).toBe(true);
		expect(await available(date)).toHaveLength(0);
	});
	it('reserves buffered slots atomically, caps OTP guesses and releases the slot', async () => {
		const slots = await available(day(4));
		const results = await Promise.all([hold(slots[0], 'race-a@example.ch'), hold(slots[3], 'race-b@example.ch')]);
		expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
		const id = results.find((r) => r.status === 201)!.body.holdId;
		for (let i = 0; i < 5; i++)
			expect((await call('POST', path + '/holds/' + id + '/confirm', { code: '000000' })).status).toBe(
				i === 4 ? 410 : 422,
			);
		expect((await available(day(4))).some((s) => s.startsAt === slots[0].startsAt)).toBe(true);
	});
	it('rotates codes after cooldown, limits resends, and reclaims expired reservations', async () => {
		const [slot] = await available(day(5)),
			email = 'resend@example.ch',
			r = await hold(slot, email);
		expect(r.status).toBe(201);
		const resend = () => call('POST', path + '/holds/' + r.body.holdId + '/resend');
		expect((await resend()).status).toBe(429);
		for (let n = 0; n < 2; n++) {
			api.clock.offset += 61000;
			expect((await resend()).status).toBe(200);
		}
		api.clock.offset += 61000;
		expect((await resend()).status).toBe(429);
		api.clock.offset += 600000;
		expect((await confirm(r.body.holdId, email)).status).toBe(410);
		const reservation = () =>
			api.owner
				.selectFrom('auth.bookingSlotReservations')
				.select('releasedAt')
				.where('holdId', '=', r.body.holdId)
				.executeTakeFirstOrThrow();
		const before = await reservation();
		expect((await available(day(5))).some((s) => s.startsAt === slot.startsAt)).toBe(true);
		expect(await reservation()).toEqual(before);
		api.clock.offset = 0;
	});
	it('retains known patients and their primary contact details; sends calendar updates and enforces cutoff', async () => {
		const slots = await available(day(9)),
			email = 'verified@example.ch',
			a = await hold(slots[0], email),
			code = api.codeIn(email),
			confirmed = await confirm(a.body.holdId, email);
		expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200);
		const firstId = confirmed.body.appointments[0].appointmentId;
		const deliveries = api.mailer.sent.length;
		const replay = await call('POST', path + '/holds/' + a.body.holdId + '/confirm', { code });
		expect(replay.body).toEqual(confirmed.body);
		expect(api.mailer.sent).toHaveLength(deliveries);
		const outbox = await api.owner
			.selectFrom('mailOutbox')
			.select(['textBody', 'htmlBody', 'attachments'])
			.where('recipient', '=', email)
			.execute();
		expect(outbox).toHaveLength(2);
		expect(JSON.stringify(outbox)).not.toContain(code);
		expect(JSON.stringify(outbox)).not.toContain('/manage/');
		const attachment = () => Buffer.from(api.mailer.last(email).attachments![0].content).toString();
		expect(attachment()).toContain('METHOD:REQUEST');
		const selected = confirmed.body.manageUrl.split('/manage/')[1],
			manage = '/public/booking/manage/' + selected;
		expect((await call('GET', manage)).body.appointments[0].appointmentId).toBe(firstId);
		const expiry = async () =>
			(
				await api.owner
					.selectFrom('auth.oneTimeTokens')
					.select('expiresAt')
					.where('appointmentId', '=', firstId)
					.where('purpose', '=', 'booking_manage')
					.executeTakeFirstOrThrow()
			).expiresAt.valueOf();
		const originalExpiry = await expiry();
		const newSlot = slots[12];
		expect(
			(
				await call('POST', manage + '/reschedule', {
					appointmentId: firstId,
					slot: { assigneeId: staffId, startsAt: newSlot.startsAt },
				})
			).status,
		).toBe(204);
		expect(await expiry()).toBeGreaterThan(originalExpiry);
		expect(attachment()).toContain('SEQUENCE:2');
		const history = await api.owner
			.selectFrom('auth.bookingSlotReservations')
			.select('releasedAt')
			.where('appointmentId', '=', firstId)
			.execute();
		expect(history).toHaveLength(2);
		expect(history.filter((r) => r.releasedAt === null)).toHaveLength(1);
		expect((await available(day(9))).some((s) => s.startsAt === slots[0].startsAt)).toBe(true);
		const next = await hold(slots[0], email, {
			phone: '+41 79 000 00 00',
			address: { street: 'Neu', houseNumber: '2', zip: '3000', city: 'Bern' },
		});
		expect(Object.keys(next.body).sort()).toEqual(Object.keys(a.body).sort());
		const confirmedAgain = await confirm(next.body.holdId, email);
		expect(confirmedAgain.status, JSON.stringify(confirmedAgain.body)).toBe(200);
		await inScope(api.db, { tenantId: admin.tenantId, userId: null }, async (tx) => {
			const records = await tx
				.selectFrom('appointments')
				.select(['id', 'partyId', 'bookingMeta'])
				.where('id', 'in', [firstId, confirmedAgain.body.appointments[0].appointmentId])
				.execute();
			expect(new Set(records.map((r) => r.partyId)).size).toBe(1);
			expect(records.find((r) => r.id !== firstId)?.bookingMeta?.addressMismatchWarning).toBe(true);
			const addresses = await tx
				.selectFrom('party_addresses')
				.select(['street', 'isPrimary', 'label'])
				.where('partyId', '=', records[0].partyId!)
				.orderBy('isPrimary', 'desc')
				.execute();
			expect(addresses).toEqual([
				{ street: 'Weg', isPrimary: true, label: '' },
				{ street: 'Neu', isPrimary: false, label: 'Online-Buchung' },
			]);
		});
		// Staff can remove a therapist after booking. The patient can still cancel the now-unassigned visit.
		await api.owner
			.updateTable('appointments')
			.set({ assigneeId: null })
			.where('id', '=', confirmedAgain.body.appointments[0].appointmentId)
			.execute();
		const cancelUrl = confirmedAgain.body.manageUrl.split('/manage/')[1];
		expect((await call('POST', '/public/booking/manage/' + cancelUrl + '/cancel', {})).status).toBe(204);
		expect(attachment()).toContain('METHOD:CANCEL');
		api.clock.offset = Date.parse(newSlot.startsAt) - Date.now() - 3600000;
		try {
			expect((await call('POST', manage + '/cancel', { appointmentId: firstId })).status).toBe(409);
		} finally {
			api.clock.offset = 0;
		}

		// The initial link lookup succeeds. Revocation commits while the appointment lock is held.
		const revoked = await duringChange(
			api.owner,
			(tx) =>
				tx.selectFrom('appointments').select('id').where('id', '=', firstId).forUpdate().executeTakeFirstOrThrow(),
			() => call('POST', manage + '/cancel', { appointmentId: firstId }),
			(tx) =>
				tx
					.updateTable('auth.oneTimeTokens')
					.set({ usedAt: new Date() })
					.where('purpose', '=', 'booking_manage')
					.where('appointmentId', '=', firstId)
					.execute(),
		);
		expect(revoked.status).toBe(404);
		const unchanged = await api.owner
			.selectFrom('appointments')
			.select('status')
			.where('id', '=', firstId)
			.executeTakeFirstOrThrow();
		expect(unchanged.status).toBe('confirmed');
	});
	it('holds manual requests until staff approval and returns conflicts before saving absences', async () => {
		await setSettings({ approvalMode: 'manual' });
		const slots = await available(day(12)),
			email = 'manual@example.ch';
		const first = await hold(slots[0], email),
			result = await confirm(first.body.holdId, email);
		expect(result.body.approvalMode).toBe('manual');
		expect(Buffer.from(api.mailer.last(email).attachments![0].content).toString()).toContain('STATUS:TENTATIVE');
		const id = result.body.appointments[0].appointmentId;
		expect((await available(day(12))).some((s) => s.startsAt === slots[0].startsAt)).toBe(false);
		const box = await call('GET', '/booking/inbox', undefined, admin.token);
		expect(box.body.some((b: { appointmentId: string }) => b.appointmentId === id)).toBe(true);
		const block = {
			userId: staffId,
			kind: 'absence',
			startsOn: day(12),
			endsOn: day(12),
			startMinute: null,
			endMinute: null,
			label: 'Persönlich',
		};
		const warning = await call('POST', '/booking/overrides', block, admin.token);
		expect(warning.body.override).toBeNull();
		expect(warning.body.conflicts.map((v: { appointmentId: string }) => v.appointmentId)).toContain(id);
		expect((await call('POST', '/booking/inbox/' + id + '/approve', {}, admin.token)).status).toBe(204);
		expect(api.mailer.last(email).attachments?.length).toBe(1);
		const second = await hold(slots[12], email);
		const other = await confirm(second.body.holdId, email);
		expect(
			(
				await call(
					'POST',
					'/booking/inbox/' + other.body.appointments[0].appointmentId + '/decline',
					{ note: 'Voll' },
					admin.token,
				)
			).status,
		).toBe(204);
		expect((await available(day(12))).some((s) => s.startsAt === slots[12].startsAt)).toBe(true);
	});
	it('issues a treatment contract to the verified address once, including on manual approval', async () => {
		const seed = await call('POST', '/contracts/templates/seed-starter', undefined, admin.token);
		expect(seed.status, JSON.stringify(seed.body)).toBe(200);
		const options = await call('GET', '/booking/contract-templates', undefined, admin.token);
		expect(options.status, JSON.stringify(options.body)).toBe(200);
		const templateId = options.body[0].id;
		await setSettings({ approvalMode: 'instant', defaultContractTemplateId: templateId });
		const email = 'contract-booking@example.ch',
			slots = await available(day(17));
		const one = await hold(slots[0], email),
			receipt = await confirm(one.body.holdId, email);
		expect(receipt.status, JSON.stringify(receipt.body)).toBe(200);
		expect(receipt.body.contractSignUrl).toBeTruthy();
		expect(api.mailer.last(email).text).toContain(receipt.body.contractSignUrl);
		const two = await hold(slots[12], email),
			again = await confirm(two.body.holdId, email);
		expect(again.status, JSON.stringify(again.body)).toBe(200);
		expect(again.body.contractSignUrl).toBeNull();
		await setSettings({ approvalMode: 'manual' });
		const other = 'manual-contract@example.ch',
			another = await hold(slots[24], other),
			pending = await confirm(another.body.holdId, other);
		expect(pending.body.contractSignUrl).toBeNull();
		const bookingManager = await api.member(admin, 'booking-manager@example.ch', ['booking.manage']);
		const approval = await call(
			'POST',
			'/booking/inbox/' + pending.body.appointments[0].appointmentId + '/approve',
			{},
			bookingManager.token,
		);
		expect(approval.status, JSON.stringify(approval.body)).toBe(204);
		expect(api.mailer.last(other).text).toContain('/contract-sign/');
	});
	it.each(['delete', 'patch', 'second signer'] as const)(
		'keeps bookings valid after template change: %s',
		async (change) => {
			const created = await call(
				'POST',
				'/contracts/templates',
				{ scope: 'physio', kind: 'editor', title: 'Intake' },
				admin.token,
			);
			expect(created.status).toBe(201);
			const templateId = created.body.id;
			const templatePath = '/contracts/templates/' + templateId;
			const publish = (multiple: boolean) => {
				const roles = [{ key: 'patient', kind: 'external', order: 1, label: 'Patient', required: true }];
				if (multiple) roles.push({ key: 'practice', kind: 'practice', order: 2, label: 'Praxis', required: true });
				return call(
					'POST',
					templatePath + '/versions',
					{
						requestId: uuid(),
						documentJson: {
							type: 'doc',
							content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Einverstanden' }] }],
						},
						signerRoles: roles,
						fields: roles.map(({ key }) => ({ id: key, type: 'signature', roleKey: key, required: true, label: key })),
					},
					admin.token,
				);
			};
			expect((await publish(false)).status).toBe(201);
			await setSettings({ approvalMode: 'manual', defaultContractTemplateId: templateId });
			const date = day(28);
			const pendingEmail = uuid() + '@example.ch';
			const pendingHold = await hold((await available(date))[0], pendingEmail);
			const pending = await confirm(pendingHold.body.holdId, pendingEmail);
			expect(pending.status).toBe(200);
			const appointmentId = pending.body.appointments[0].appointmentId;

			await setSettings({ approvalMode: 'instant' });
			const email = uuid() + '@example.ch';
			const instantHold = await hold((await available(date))[0], email);
			const warnings = async (kind: 'unavailable' | 'skipped') =>
				(
					await api.owner
						.selectFrom('notifications')
						.select('message')
						.where('tenantId', '=', admin.tenantId)
						.where('userId', '=', staffId)
						.execute()
				).filter((n) => n.message.key === 'ui.ws.notification.booking_contract_' + kind).length;
			const beforeChange = await warnings('unavailable');
			const beforeSkip = await warnings('skipped');
			if (change === 'second signer') expect((await publish(true)).status).toBe(201);
			else if (change === 'delete')
				expect((await call('DELETE', templatePath, undefined, admin.token)).status).toBe(204);
			else {
				const { body } = await call('GET', templatePath, undefined, admin.token);
				expect(
					(await call('PATCH', templatePath, { archived: true, revision: body.revision }, admin.token)).status,
				).toBe(200);
			}
			expect(
				(await call('GET', '/booking/settings', undefined, admin.token)).body.defaultContractTemplateId,
			).toBeNull();
			expect(await warnings('unavailable')).toBe(beforeChange + 1);
			const stale = () =>
				api.owner
					.updateTable('bookingSettings')
					.set({ defaultContractTemplateId: templateId })
					.where('tenantId', '=', admin.tenantId)
					.execute();

			// Earlier releases could leave this reference behind. Exercise each confirmation entry point.
			if (change === 'patch') await stale();
			const confirmed = await confirm(instantHold.body.holdId, email);
			expect(confirmed.status).toBe(200);
			expect(confirmed.body.contractSignUrl).toBeNull();
			expect(confirmed.body.appointments[0].status).toBe('confirmed');
			if (change !== 'patch') await stale();
			const approve = () => call('POST', '/booking/inbox/' + appointmentId + '/approve', {}, admin.token);
			expect((await approve()).status).toBe(204);
			expect((await approve()).status).toBe(204);
			expect(await warnings('skipped')).toBe(beforeSkip + 1);
			for (const to of [email, pendingEmail]) {
				const mail = api.mailer.last(to);
				expect(mail.text).not.toContain('/contract-sign/');
				expect(Buffer.from(mail.attachments![0].content).toString()).toContain('METHOD:REQUEST');
			}
			const target = change === 'patch' ? confirmed.body.appointments[0].appointmentId : appointmentId;
			expect(
				await api.owner
					.selectFrom('audit')
					.select('target')
					.where('target', '=', target)
					.where('action', '=', 'booking.contract_skipped')
					.execute(),
			).toEqual([{ target }]);
		},
	);

	it('formats the confirmation email in the practice time zone and keeps the calendar instant', async () => {
		const timeZone = 'America/New_York';
		await api.owner.updateTable('tenants').set({ timeZone }).where('id', '=', admin.tenantId).execute();
		try {
			await setSettings({ approvalMode: 'instant', defaultContractTemplateId: null });
			const email = 'timezone@example.ch',
				[slot] = await available(day(29));
			const h = await hold(slot, email);
			expect((await confirm(h.body.holdId, email)).status).toBe(200);
			const mail = api.mailer.last(email);
			const startsAt = new Date(slot.startsAt);
			expect(mail.text).toContain(
				new Intl.DateTimeFormat('de-CH', { timeZone, dateStyle: 'long', timeStyle: 'short' }).format(startsAt),
			);
			expect(Buffer.from(mail.attachments![0].content).toString()).toContain(
				'DTSTART:' +
					startsAt
						.toISOString()
						.replace(/[-:]/g, '')
						.replace(/\.\d{3}/, ''),
			);
		} finally {
			await api.owner
				.updateTable('tenants')
				.set({ timeZone: 'Europe/Zurich' })
				.where('id', '=', admin.tenantId)
				.execute();
		}
	});
	it('protects an active hold against overlapping staff calendar writes', async () => {
		const slots = await available(day(18)),
			slot = slots[0],
			record = await hold(slot, 'collision@example.ch');
		expect(record.status).toBe(201);
		const op = {
			op: 'PUT',
			table: 'appointments',
			id: uuid(),
			data: {
				title: 'Internal',
				kind: 'physio',
				status: 'planned',
				starts_at: slot.startsAt,
				ends_at: new Date(Date.parse(slot.startsAt) + 1800000).toISOString(),
				assignee_id: staffId,
			},
		};
		const write = () => call('POST', '/sync/write', { ops: [op] }, admin.token);
		const conflict = await write();
		expect(conflict.status, JSON.stringify(conflict.body)).toBe(409);
		for (let i = 0; i < 5; i++)
			await call('POST', path + '/holds/' + record.body.holdId + '/confirm', { code: '000000' });
		const free = await write();
		expect(free.status, JSON.stringify(free.body)).toBe(200);
	});
	it('reminds the verified booking address only after approval, even when the practice reschedules its reminder queue', async () => {
		await setSettings({ approvalMode: 'manual' });
		const email = 'verified-secondary@example.ch',
			primary = 'primary@example.ch';
		const patient = personPartyOps({ firstName: 'Lea', lastName: 'Test', email: primary });
		const source = patient.ops.find((op) => op.table === 'party_contact_points')!;
		const created = await call(
			'POST',
			'/sync/write',
			{ ops: [...patient.ops, { ...source, id: uuid(), data: { ...source.data, value: email, is_primary: 0 } }] },
			admin.token,
		);
		expect(created.status, JSON.stringify(created.body)).toBe(200);
		const [slot] = await available(day(19)),
			r = await hold(slot, email),
			confirmed = await confirm(r.body.holdId, email);
		expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200);
		const id = confirmed.body.appointments[0].appointmentId;
		const settings = { confirmation: true, reminder: true, hoursBefore: 24, text: '', spitexVisits: false };
		expect((await call('POST', '/mail/appointment-settings', settings, admin.token)).status).toBe(204);
		const due = () =>
			api.owner
				.selectFrom('auth.appointmentReminders')
				.select('dueAt')
				.where('appointmentId', '=', id)
				.executeTakeFirst();
		expect(await due()).toBeUndefined();
		expect((await call('POST', '/booking/inbox/' + id + '/approve', {}, admin.token)).status).toBe(204);
		expect(await due()).toBeDefined();
		const before = api.mailer.sent.filter((m) => m.to === email).length;
		api.clock.offset = Date.parse(slot.startsAt) - Date.now() - 23 * 3600000;
		try {
			await api.appointmentReminders.dispatch();
			await api.mailWorker.drain();
		} finally {
			api.clock.offset = 0;
		}
		expect(api.mailer.sent.filter((m) => m.to === email)).toHaveLength(before + 1);
		expect(api.mailer.sent.filter((m) => m.to === primary)).toHaveLength(0);
	});
});

it('keeps bookings on a family mailbox isolated and does not restore archived patients', async () => {
	const { tenantId } = admin;
	await inScope(api.db, { tenantId, userId: null }, async (tx) => {
		const book = (firstName: string, birthday?: string) =>
			bookingPatient(tx, tenantId, {
				typeId,
				slots: [{ startsAt: day(8) + 'T11:00:00Z', assigneeId: staffId }],
				firstName,
				lastName: 'Müller',
				birthday,
				email: 'family-isolation@example.ch',
				phone: '079 123 45 67',
				address: { street: 'Gasse', houseNumber: '1', city: 'Zürich', zip: '8000' },
				privacyAccepted: true,
				cancellationPolicyAccepted: true,
			});
		const first = await book('Lea', '1980-01-01');
		const other = await book('Anna');
		expect(other.partyId).not.toBe(first.partyId);
		expect(other.addressMismatchWarning).toBe(true);
		expect(await book('anna')).toEqual({ partyId: other.partyId, addressMismatchWarning: false });
		const namesake = await book('Lea', '2010-01-01');
		const unclear = await book('Lea');
		expect(new Set([first, other, namesake, unclear].map((p) => p.partyId)).size).toBe(4);
		expect(unclear.addressMismatchWarning).toBe(true);
		await tx.updateTable('parties').set({ archived: true }).where('id', '=', other.partyId).execute();
		expect((await book('Anna')).partyId).not.toBe(other.partyId);
	});
});
