import assert from 'node:assert/strict';
import { inScope } from '@clinks/db/scope';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { uuid } from '../../src/crypto.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
let admin: Awaited<ReturnType<Api['administrator']>>;
let adminId: string;

beforeAll(async () => {
	api = await startApi();
	admin = await api.administrator('plan-admin@example.ch', 'Spitex Plan AG');
	adminId = (
		await api.owner
			.selectFrom('memberships')
			.select('userId')
			.where('tenantId', '=', admin.tenantId)
			.executeTakeFirstOrThrow()
	).userId;
});

afterAll(async () => {
	await api?.stop();
});

function write(token: string, ops: unknown[]) {
	return api.client().call('POST', '/sync/write', { token, body: { ops } });
}

/** A second member of the admin's tenant with a custom role. */
async function member(email: string, permissions: string[]) {
	const { browser, token } = await api.signedUp(email);
	const roleId = uuid();
	await api.owner
		.insertInto('roles')
		.values({ id: roleId, tenantId: admin.tenantId, kind: 'custom', name: email, permissions })
		.execute();
	const user = await api.owner.selectFrom('users').select('id').where('email', '=', email).executeTakeFirstOrThrow();
	await api.owner
		.insertInto('memberships')
		.values({ id: uuid(), tenantId: admin.tenantId, userId: user.id, roleId })
		.execute();
	const switched = await browser.call('POST', '/me/tenant', { token, body: { tenantId: admin.tenantId } });
	assert.equal(switched.status, 200, JSON.stringify(switched.body));
	return { id: user.id, token: switched.body.accessToken as string };
}

const visit = (assigneeId: string | null, start: string, overrides: Record<string, unknown> = {}) => ({
	title: 'Grundpflege',
	kind: 'spitex',
	status: 'planned',
	assignee_id: assigneeId,
	starts_at: start,
	ends_at: new Date(Date.parse(start) + 45 * 60_000).toISOString(),
	location: '',
	notes: '',
	...overrides,
});

const release = (weekStart: string, releasedBy: string) => ({ week_start: weekStart, released_by: releasedBy });

/** What a user sees of the appointments under row-level security. */
function visible(userId: string) {
	return inScope(api.db, { tenantId: admin.tenantId, userId }, (tx) =>
		tx.selectFrom('appointments').select('id').orderBy('startsAt').execute(),
	).then((rows) => rows.map((row) => row.id));
}

describe('releasing the Spitex plan', () => {
	it('shows staff their own visits only once the week is released, and hides them again', async () => {
		const staff = await member('plan-staff@example.ch', ['spitex.own.read']);
		const [own, colleague, sundayNight, meeting, releaseId] = [uuid(), uuid(), uuid(), uuid(), uuid()];
		const created = await write(admin.token, [
			{ op: 'PUT', table: 'appointments', id: own, data: visit(staff.id, '2026-12-08T08:00:00.000Z') },
			{ op: 'PUT', table: 'appointments', id: colleague, data: visit(adminId, '2026-12-08T09:00:00.000Z') },
			// Sunday 23:30 in Zurich is 22:30 UTC: it belongs to the week before, not to the one that starts on the 7th.
			{ op: 'PUT', table: 'appointments', id: sundayNight, data: visit(staff.id, '2026-12-06T22:30:00.000Z') },
			{
				op: 'PUT',
				table: 'appointments',
				id: meeting,
				data: visit(staff.id, '2026-12-08T12:00:00.000Z', { kind: 'meeting' }),
			},
		]);
		assert.equal(created.status, 200, JSON.stringify(created.body));
		// Drafts: staff see nothing of the plan; other appointments keep the tenant-wide rule.
		assert.deepEqual(await visible(staff.id), [meeting]);
		assert.equal((await visible(adminId)).length, 4);

		const released = await write(admin.token, [
			{ op: 'PUT', table: 'spitex_week_releases', id: releaseId, data: release('2026-12-07', adminId) },
		]);
		assert.equal(released.status, 200, JSON.stringify(released.body));
		const flags = await api.owner.selectFrom('appointments').select(['id', 'published']).execute();
		assert.deepEqual(Object.fromEntries(flags.map((row) => [row.id, row.published])), {
			[own]: true,
			[colleague]: true,
			[sundayNight]: false,
			[meeting]: false,
		});
		assert.deepEqual(await visible(staff.id), [own, meeting]);

		// A visit planned into a released week is visible at once; moved out of it, it is a draft again.
		const late = uuid();
		await write(admin.token, [
			{ op: 'PUT', table: 'appointments', id: late, data: visit(staff.id, '2026-12-10T08:00:00.000Z') },
		]);
		assert.deepEqual(await visible(staff.id), [own, meeting, late]);
		await write(admin.token, [
			{
				op: 'PATCH',
				table: 'appointments',
				id: late,
				data: { starts_at: '2026-12-15T08:00:00.000Z', ends_at: '2026-12-15T08:45:00.000Z' },
			},
		]);
		assert.deepEqual(await visible(staff.id), [own, meeting]);
		// Reassigned to someone else, it leaves the first person's view.
		await write(admin.token, [{ op: 'PATCH', table: 'appointments', id: own, data: { assignee_id: adminId } }]);
		assert.deepEqual(await visible(staff.id), [meeting]);
		await write(admin.token, [{ op: 'PATCH', table: 'appointments', id: own, data: { assignee_id: staff.id } }]);

		const withdrawn = await write(admin.token, [{ op: 'DELETE', table: 'spitex_week_releases', id: releaseId }]);
		assert.equal(withdrawn.status, 200);
		assert.deepEqual(await visible(staff.id), [meeting]);
		assert.equal(
			(await api.owner.selectFrom('appointments').select('id').where('published', '=', true).execute()).length,
			0,
		);
		const actions = await api.owner.selectFrom('audit').select('action').where('target', '=', releaseId).execute();
		assert.deepEqual(actions.map((entry) => entry.action).sort(), ['plan.created', 'plan.deleted']);
	});

	it('lets only people with the release permission release, for a whole week and in their own name', async () => {
		const staff = await member('plan-reader@example.ch', ['spitex.own.read']);
		const planner = await member('plan-planner@example.ch', [
			'calendar.read',
			'calendar.write',
			'spitex.read',
			'spitex.write',
		]);
		const blind = await member('plan-blind@example.ch', ['spitex.release']);
		const put = (token: string, data: unknown, id = uuid()) =>
			write(token, [{ op: 'PUT', table: 'spitex_week_releases', id, data }]);
		assert.equal((await put(staff.token, release('2026-12-21', staff.id))).status, 403);
		assert.equal((await put(planner.token, release('2026-12-21', planner.id))).status, 403);
		// Releasing without seeing the plan would release unseen work.
		assert.equal((await put(blind.token, release('2026-12-21', blind.id))).status, 403);
		assert.equal((await put(admin.token, release('2026-12-21', staff.id))).status, 403);
		assert.equal((await put(admin.token, release('2026-12-22', adminId))).status, 400);
		const id = uuid();
		assert.equal((await put(admin.token, release('2026-12-21', adminId), id)).status, 200);
		assert.equal((await put(admin.token, release('2026-12-21', adminId))).status, 409);
		assert.equal(
			(
				await write(admin.token, [
					{ op: 'PATCH', table: 'spitex_week_releases', id, data: { week_start: '2026-12-28' } },
				])
			).status,
			403,
		);
		// The flag is the server's: an upload cannot publish a single visit.
		const sneaky = await write(admin.token, [
			{
				op: 'PUT',
				table: 'appointments',
				id: uuid(),
				data: { ...visit(adminId, '2027-01-05T08:00:00.000Z'), published: 1 },
			},
		]);
		assert.equal(sneaky.status, 400);
	});

	it('tells the people concerned in the app and by mail, once, and never names a client', async () => {
		const staff = await member('plan-notify@example.ch', ['spitex.own.read']);
		const quiet = await member('plan-quiet@example.ch', ['spitex.own.read']);
		await api.owner
			.updateTable('users')
			.set({ notificationPreferences: { inApp: true, email: false, push: false, digest: 'never' } })
			.where('id', '=', quiet.id)
			.execute();
		const notices = (userId: string) =>
			api.owner
				.selectFrom('notifications')
				.select(['message', 'href', 'kind'])
				.where('userId', '=', userId)
				.orderBy('createdAt')
				.execute()
				.then((rows) => rows.map((row) => (row.message as { key: string }).key.replace('ui.ws.notification.', '')));
		const mailsTo = (email: string) => api.mailer.sent.filter((mail) => mail.to === email);
		const [first, second, mine, draft, releaseId] = [uuid(), uuid(), uuid(), uuid(), uuid()];
		await write(admin.token, [
			{
				op: 'PUT',
				table: 'appointments',
				id: first,
				data: visit(staff.id, '2027-03-02T08:00:00.000Z', { title: 'Frau Geheim' }),
			},
			{ op: 'PUT', table: 'appointments', id: second, data: visit(quiet.id, '2027-03-02T09:00:00.000Z') },
			{ op: 'PUT', table: 'appointments', id: mine, data: visit(adminId, '2027-03-02T10:00:00.000Z') },
			{ op: 'PUT', table: 'appointments', id: draft, data: visit(staff.id, '2027-03-09T08:00:00.000Z') },
		]);
		// Planning a draft concerns nobody yet.
		assert.deepEqual(await notices(staff.id), []);

		await write(admin.token, [
			{ op: 'PUT', table: 'spitex_week_releases', id: releaseId, data: release('2027-03-01', adminId) },
		]);
		assert.deepEqual(await notices(staff.id), ['plan_released']);
		assert.deepEqual(await notices(quiet.id), ['plan_released']);
		// Whoever releases knows; whoever turned mails off gets none.
		assert.deepEqual(await notices(adminId), []);
		assert.equal(mailsTo('plan-quiet@example.ch').length, 1); // only the sign-up code
		const mail = api.mailer.last('plan-notify@example.ch');
		assert.match(mail.subject, /KW 9/);
		assert.match(mail.text, /http:\/\/web\.test\/#\/visits\?week=2027-03-01/);
		assert.match(mail.text, /1\. März bis 7\. März/);
		assert.doesNotMatch(`${mail.subject} ${mail.text}`, /Geheim|Grundpflege/);
		const row = await api.owner
			.selectFrom('notifications')
			.select(['kind', 'href'])
			.where('userId', '=', staff.id)
			.executeTakeFirstOrThrow();
		assert.deepEqual(row, { kind: 'plan', href: '/visits?week=2027-03-01' });

		// A change after the release: one notice, however often the visit is dragged around right after.
		const sent = mailsTo('plan-notify@example.ch').length;
		const move = (start: string) =>
			write(admin.token, [
				{
					op: 'PATCH',
					table: 'appointments',
					id: first,
					data: { starts_at: start, ends_at: new Date(Date.parse(start) + 45 * 60_000).toISOString() },
				},
			]);
		await move('2027-03-02T11:00:00.000Z');
		await move('2027-03-02T11:30:00.000Z');
		// The same time spelled with an offset, and a new title, change nothing for the person.
		await move('2027-03-02T12:30:00.000+01:00');
		await write(admin.token, [{ op: 'PATCH', table: 'appointments', id: first, data: { title: 'Frau Geheim (neu)' } }]);
		assert.deepEqual(await notices(staff.id), ['plan_released', 'plan_changed']);
		assert.equal(mailsTo('plan-notify@example.ch').length, sent + 1);
		assert.match(api.mailer.last('plan-notify@example.ch').subject, /geändert/);
		// A draft week stays silent, and so does a change to someone else's visit.
		await write(admin.token, [
			{
				op: 'PATCH',
				table: 'appointments',
				id: draft,
				data: { starts_at: '2027-03-09T10:00:00.000Z', ends_at: '2027-03-09T10:45:00.000Z' },
			},
		]);
		assert.equal(mailsTo('plan-notify@example.ch').length, sent + 1);

		// Reassigned: the new person hears about it. Removing their other visit right after is the same news.
		await write(admin.token, [{ op: 'PATCH', table: 'appointments', id: first, data: { assignee_id: quiet.id } }]);
		assert.deepEqual(await notices(quiet.id), ['plan_released', 'plan_changed']);
		assert.equal((await write(admin.token, [{ op: 'DELETE', table: 'appointments', id: second }])).status, 200);
		assert.deepEqual(await notices(quiet.id), ['plan_released', 'plan_changed']);

		await write(admin.token, [{ op: 'DELETE', table: 'spitex_week_releases', id: releaseId }]);
		assert.deepEqual((await notices(quiet.id)).at(-1), 'plan_withdrawn');
		assert.deepEqual(await notices(staff.id), ['plan_released', 'plan_changed']);
		// Staff read and tick off their own notifications; the sender cannot read them back.
		const seen = await inScope(api.db, { tenantId: admin.tenantId, userId: adminId }, (tx) =>
			tx.selectFrom('notifications').select('id').where('kind', '=', 'plan').execute(),
		);
		assert.deepEqual(seen, []);
	});

	it('keeps Spitex visits to the planners: the calendar permission alone does not change them', async () => {
		const reception = await member('plan-reception@example.ch', ['calendar.read', 'calendar.write']);
		const id = uuid();
		await write(admin.token, [
			{ op: 'PUT', table: 'appointments', id, data: visit(adminId, '2027-02-02T08:00:00.000Z') },
		]);
		assert.equal(
			(
				await write(reception.token, [
					{ op: 'PUT', table: 'appointments', id: uuid(), data: visit(null, '2027-02-02T10:00:00.000Z') },
				])
			).status,
			403,
		);
		assert.equal((await visible(reception.id)).includes(id), false);
		// Who sees the plan but may not plan cannot remove a visit either.
		const viewer = await member('plan-viewer@example.ch', ['calendar.read', 'calendar.write', 'spitex.read']);
		assert.equal((await write(viewer.token, [{ op: 'DELETE', table: 'appointments', id }])).status, 403);
		await write(reception.token, [{ op: 'DELETE', table: 'appointments', id }]);
		// Unseen under row-level security, a patch has nothing to change.
		await write(reception.token, [{ op: 'PATCH', table: 'appointments', id, data: { title: 'X' } }]);
		assert.equal(
			(await api.owner.selectFrom('appointments').select('title').where('id', '=', id).executeTakeFirstOrThrow()).title,
			'Grundpflege',
		);
	});
});
it('generates alternate days in tenant time and switches back to weekly visits without duplicates', async () => {
	const partyId = uuid();
	const id = uuid();
	await api.owner
		.insertInto('parties')
		.values({ id: partyId, tenantId: admin.tenantId, kind: 'person', displayName: 'Muster' })
		.execute();
	const data = {
		party_id: partyId,
		title: 'Begleitung',
		notes: '',
		starts_on: '2027-03-22',
		ends_on: '2027-04-04',
		weekdays: [],
		interval_days: 2,
		start_time: '09:00',
		duration_minutes: 30,
	};
	const put = { op: 'PUT', table: 'spitex_visit_needs', id, data };
	for (const invalid of [
		{ interval_days: 0 },
		{ interval_days: -2 },
		{ interval_days: 1.5 },
		{ interval_days: null },
		{ weekdays: [1] },
		{ interval_weeks: 1 },
		{ interval_days: null, weekdays: [2], interval_weeks: 0 },
	]) {
		const result = await write(admin.token, [{ ...put, data: { ...data, ...invalid } }]);
		assert.equal(result.status, 400, JSON.stringify(result.body));
	}
	const extend = { op: 'PATCH', table: put.table, id, data: { starts_on: '2027-04-05', ends_on: '2027-04-07' } };
	const weekly = {
		...extend,
		data: { starts_on: '2027-04-09', ends_on: '2027-04-29', weekdays: [1, 4], interval_days: null, interval_weeks: 2 },
	};
	const everyEightDays = {
		...extend,
		data: { starts_on: '2027-04-30', ends_on: '2027-05-17', weekdays: [], interval_days: 8, interval_weeks: null },
	};
	for (const op of [put, put, extend, extend, weekly, everyEightDays]) {
		const result = await write(admin.token, [op]);
		assert.equal(result.status, 200, JSON.stringify(result.body));
	}
	const rows = await api.owner
		.selectFrom('appointments')
		.selectAll()
		.where('seriesId', '=', id)
		.orderBy('startsAt')
		.execute();
	assert.ok(rows.every((row) => row.assigneeId === null && row.partyId === partyId));
	assert.deepEqual(
		rows.map((row) => new Date(String(row.startsAt)).toISOString()),
		[
			'2027-03-22T08:00:00.000Z',
			'2027-03-24T08:00:00.000Z',
			'2027-03-26T08:00:00.000Z',
			'2027-03-28T07:00:00.000Z',
			'2027-03-30T07:00:00.000Z',
			'2027-04-01T07:00:00.000Z',
			'2027-04-03T07:00:00.000Z',
			'2027-04-05T07:00:00.000Z',
			'2027-04-07T07:00:00.000Z',
			'2027-04-12T07:00:00.000Z',
			'2027-04-15T07:00:00.000Z',
			'2027-04-26T07:00:00.000Z',
			'2027-04-29T07:00:00.000Z',
			'2027-04-30T07:00:00.000Z',
			'2027-05-08T07:00:00.000Z',
			'2027-05-16T07:00:00.000Z',
		],
	);
});

it('generates open visits once per period in tenant time and preserves a moved visit', async () => {
	const partyId = uuid(),
		id = uuid();
	await api.owner
		.insertInto('parties')
		.values({ id: partyId, tenantId: admin.tenantId, kind: 'person', displayName: 'Muster' })
		.execute();
	const data = {
		party_id: partyId,
		title: 'Einkaufen',
		notes: 'Tasche mitbringen',
		starts_on: '2027-03-22',
		ends_on: '2027-03-29',
		weekdays: [1],
		start_time: '09:00',
		duration_minutes: 35,
	};
	const put = { op: 'PUT', table: 'spitex_visit_needs', id, data };
	const send = async (op: unknown) => {
		const res = await write(admin.token, [op]);
		assert.equal(res.status, 200, JSON.stringify(res.body));
	};
	await send(put);
	await send(put);
	const visits = () =>
		api.owner.selectFrom('appointments').selectAll().where('seriesId', '=', id).orderBy('startsAt').execute();
	const created = await visits();
	assert.deepEqual(
		created.map((v) => new Date(String(v.startsAt)).toISOString()),
		['2027-03-22T08:00:00.000Z', '2027-03-29T07:00:00.000Z'],
	);
	assert.ok(created.every((v) => v.assigneeId === null && v.title === data.title && v.partyId === partyId));
	await api.owner
		.updateTable('appointments')
		.set({ title: 'Individuell geändert' })
		.where('id', '=', String(created[0].id))
		.execute();
	const patch = {
		op: 'PATCH',
		table: 'spitex_visit_needs',
		id,
		data: { starts_on: '2027-04-01', ends_on: '2027-04-05', title: 'Begleitung' },
	};
	await send(patch);
	await send(patch);
	assert.deepEqual(
		(await visits()).map((v) => v.title),
		['Individuell geändert', 'Einkaufen', 'Begleitung'],
	);
	// Imports carry the historical visits as separate rows. Replaying the snapshot must not schedule new visits.
	const importedId = uuid();
	const snapshot = { ops: [{ ...put, id: importedId }] };
	for (let attempt = 0; attempt < 2; attempt++) {
		const result = await api.client().call('POST', '/sync/import', { token: admin.token, body: snapshot });
		assert.equal(result.status, 200, JSON.stringify(result.body));
	}
	assert.equal(
		(await api.owner.selectFrom('appointments').select('id').where('seriesId', '=', importedId).execute()).length,
		0,
	);
	const other = await api.administrator('other-care@example.ch', 'Andere Spitex');
	assert.notEqual((await write(other.token, [{ ...put, id: uuid() }])).status, 200);
	const staff = await member('need-staff@example.ch', ['spitex.own.read']);
	assert.equal((await write(staff.token, [put])).status, 403);
});

it('applies an approved weekday change and recurring assignment only to matching visits and periods', async () => {
	const id = uuid(),
		partyId = uuid(),
		tenantId = admin.tenantId;
	await api.owner
		.insertInto('parties')
		.values({ id: partyId, tenantId, kind: 'person', displayName: 'Wochenplan' })
		.execute();
	const base = {
		party_id: partyId,
		title: 'Pflege',
		notes: '',
		starts_on: '2032-01-05',
		ends_on: '2032-01-16',
		weekdays: [1, 2],
		start_time: '08:00',
		duration_minutes: 30,
	};
	const upload = (op: string, data: object) => write(admin.token, [{ op, id, table: 'spitex_visit_needs', data }]);
	assert.equal((await upload('PUT', base)).status, 200);
	const load = () =>
		api.owner.selectFrom('appointments').selectAll().where('seriesId', '=', id).orderBy('startsAt').execute();
	const initial = await load();
	assert.equal(initial.length, 4);
	assert.equal(initial[1].visitOrigin?.date, '2032-01-06');
	await api.owner
		.updateTable('appointments')
		.set({ remindedAt: new Date('2032-01-05T08:00:00Z') })
		.where('id', '=', initial[1].id)
		.execute();
	const edit = {
		kind: 'edit',
		from: '2032-01-06',
		days: [2],
		title: 'Morgenpflege',
		startTime: '09:15',
		durationMinutes: 45,
		arrivalWindow: { from: '08:00', to: '10:00' },
		service: 'basic_care',
	};
	const post = (body: object, token = admin.token) =>
		api.client().call('POST', '/spitex/needs/' + id + '/rules', { body, token });
	const choices = (rows: typeof initial) => rows.map((v) => ({ id: v.id, revision: v.revision, include: true }));
	const change = { action: edit, revision: 1, visits: choices([initial[1], initial[3]]) };
	const noRights = await member('week-read@example.ch', ['spitex.read', 'calendar.read', 'calendar.write']);
	assert.equal((await post(change, noRights.token)).status, 403);
	const foreign = await api.administrator('other-week@example.ch', 'Andere Praxis');
	assert.equal((await post(change, foreign.token)).status, 404);
	await api.owner
		.updateTable('appointments')
		.set({ revision: 2, title: 'Ausnahme' })
		.where('id', '=', initial[3].id)
		.execute();
	assert.equal((await post(change)).status, 409);
	change.visits[1].revision = 2;
	change.visits[1].include = false;
	const edited = await post(change);
	assert.equal(edited.status, 200, JSON.stringify(edited.body));
	assert.deepEqual(edited.body, { changed: 1, conflicts: 0 });
	const visits = await load();
	assert.deepEqual(
		visits.map((v) => v.title),
		['Pflege', 'Morgenpflege', 'Pflege', 'Ausnahme'],
	);
	assert.equal(visits[1].startsAt.toISOString(), '2032-01-06T08:15:00.000Z');
	assert.equal(visits[1].service, 'basic_care');
	const worker = await member('repeat-worker@example.ch', ['spitex.own.read']);
	for (const weekStart of ['2032-01-05', '2032-01-19', '2032-02-16']) {
		const shift = await api.client().call('PUT', '/spitex/capacity', {
			token: admin.token,
			body: {
				userId: worker.id,
				weekStart,
				revision: 0,
				windows: [{ weekday: 2, startMinute: 420, endMinute: 720 }],
			},
		});
		assert.equal(shift.status, 200, JSON.stringify(shift.body));
	}
	const schedule = { kind: 'assign', unit: 'weeks', interval: 2, from: '2032-01-06', until: null, userId: worker.id };
	const assign = { revision: 2, action: schedule, visits: choices([visits[1]]) };
	assert.equal((await post({ ...assign, action: { ...schedule, userId: uuid() } })).status, 403);
	const result = await post(assign);
	assert.equal(result.status, 200, JSON.stringify(result.body));
	assert.deepEqual(result.body, { changed: 1, conflicts: 0 });
	const extend = await upload('PATCH', { starts_on: '2032-01-19', ends_on: '2032-02-03' });
	assert.equal(extend.status, 200, JSON.stringify(extend.body));
	const extended = await load();
	assert.deepEqual(
		extended.filter((v) => v.assigneeId === worker.id).map((v) => v.visitOrigin?.date),
		['2032-01-06', '2032-01-20'],
	);
	assert.equal(extended.at(-1)?.visitOrigin?.conflict, true);
	assert.equal(extended.at(-1)?.assigneeId, null);
	assert.equal(extended.at(-1)?.title, 'Morgenpflege');
	const need = await api.owner
		.selectFrom('spitex_visit_needs')
		.selectAll()
		.where('id', '=', id)
		.executeTakeFirstOrThrow();
	const missing = await post({ revision: need.revision, action: { kind: 'revoke', ruleId: uuid() }, visits: [] });
	assert.equal(missing.status, 409);
	const stop = await post({
		revision: need.revision,
		action: { kind: 'revoke', ruleId: need.visitRules?.assignments[0].id },
		visits: [],
	});
	assert.equal(stop.status, 200, JSON.stringify(stop.body));
	assert.equal((await upload('PATCH', { starts_on: '2032-02-16', ends_on: '2032-02-17' })).status, 200);
	assert.equal((await load()).at(-1)?.assigneeId, null);
}, 30000);
