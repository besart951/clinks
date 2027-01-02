import { duringChange } from './concurrent-write.ts';
import assert from 'node:assert/strict';
import { sql } from 'kysely';
import { inScope } from '@clinks/db/scope';
import { monthTargetMinutes, workDayKinds, workBlockKinds, workWeekStatuses } from '@clinks/domain/work-time';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { uuid } from '../../src/crypto.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
let admin: Awaited<ReturnType<Api['administrator']>>;
let staff: { token: string; id: string };
const sub = (token: string) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).sub as string;

beforeAll(async () => {
	api = await startApi();
	admin = await api.administrator('time-lead@example.ch', 'Spitex Zeit');
	const member = await api.member(admin, 'time-staff@example.ch', ['time.track']);
	staff = { token: member.token, id: sub(member.token) };
});
afterAll(async () => {
	await api?.stop();
});

const write = (ops: unknown[], token: string) => admin.browser.call('POST', '/sync/write', { token, body: { ops } });
const block = (userId: string, date = '2026-12-03', id = uuid()) => ({
	op: 'PUT',
	table: 'work_time_blocks',
	id,
	data: {
		user_id: userId,
		date,
		starts_at: date + 'T07:30:00.000Z',
		ends_at: date + 'T12:00:00.000Z',
		kind: 'work',
		note: 'Tour Süd',
	},
});
const week = (userId: string, status = 'submitted', id = uuid()) => ({
	op: 'PUT',
	table: 'work_time_weeks',
	id,
	data: { user_id: userId, week_start: '2026-11-30', status },
});

describe('working time', () => {
	it('records one’s own time only', async () => {
		assert.equal((await write([block(staff.id)], staff.token)).status, 200);
		assert.equal((await write([block(sub(admin.token))], staff.token)).status, 403);
		const day = {
			op: 'PUT',
			table: 'work_time_days',
			id: uuid(),
			data: { user_id: staff.id, date: '2026-12-04', kind: 'vacation', half: true, note: '', extras: [] },
		};
		assert.equal((await write([day], staff.token)).status, 403);
	});

	it('shows a person their own rows and the approver everyone’s', async () => {
		const rows = (userId: string) =>
			inScope(api.db, { tenantId: admin.tenantId, userId }, (tx) =>
				tx.selectFrom('work_time_blocks').select('userId').execute(),
			);
		await write([block(sub(admin.token))], admin.token);
		assert.deepEqual([...new Set((await rows(staff.id)).map((r) => r.userId))], [staff.id]);
		assert.equal(new Set((await rows(sub(admin.token))).map((r) => r.userId)).size, 2);
	});

	it('locks a handed-in week until it is withdrawn, and lets only approvers approve', async () => {
		const id = uuid();
		const own = block(staff.id);
		assert.equal((await write([own], staff.token)).status, 200);
		assert.equal((await write([week(staff.id, 'submitted', id)], staff.token)).status, 200);
		const locked = await write([{ ...own, op: 'PATCH', data: { note: 'nachher' } }], staff.token);
		assert.equal(locked.status, 409);
		assert.equal(locked.body.error.code, 'error.ws.time.week_locked');
		assert.equal((await write([block(staff.id, '2026-12-01')], staff.token)).status, 409);
		// Not one's own approval, and not someone else's hand-in.
		assert.equal(
			(await write([{ ...week(staff.id), id, op: 'PATCH', data: { status: 'approved' } }], staff.token)).status,
			403,
		);
		assert.equal((await write([week(staff.id)], admin.token)).status, 403);
		assert.equal(
			(
				await write(
					[{ op: 'PATCH', table: 'work_time_weeks', id, data: { status: 'approved', week_start: '2026-12-07' } }],
					admin.token,
				)
			).status,
			403,
		);
		assert.equal(
			(await write([{ op: 'PATCH', table: 'work_time_weeks', id, data: { status: 'approved' } }], admin.token)).status,
			200,
		);
		const decided = await api.owner
			.selectFrom('work_time_weeks')
			.selectAll()
			.where('id', '=', id)
			.executeTakeFirstOrThrow();
		assert.equal(decided.decidedBy, sub(admin.token));
		assert.ok(decided.decidedAt);
		// Approved: the owner can no longer withdraw it; the approver can hand it back.
		assert.equal((await write([{ op: 'DELETE', table: 'work_time_weeks', id }], staff.token)).status, 403);
		assert.equal((await write([{ op: 'DELETE', table: 'work_time_weeks', id }], admin.token)).status, 200);
		assert.equal((await write([{ ...own, op: 'PATCH', data: { note: 'korrigiert' } }], staff.token)).status, 200);
	});

	it('keeps other workspaces out', async () => {
		const other = await api.administrator('time-other@example.ch', 'Andere Spitex');
		const foreign = block(staff.id);
		assert.equal((await write([foreign], staff.token)).status, 200);
		assert.equal((await write([{ ...foreign, op: 'PATCH', data: { note: 'fremd' } }], other.token)).status, 403);
		const seen = await inScope(api.db, { tenantId: other.tenantId, userId: sub(other.token) }, (tx) =>
			tx.selectFrom('work_time_blocks').select('id').execute(),
		);
		assert.equal(seen.length, 0);
	});

	it('checks the same kinds in the database as in the domain', async () => {
		for (const [table, values] of [
			['work_time_blocks', workBlockKinds],
			['work_time_days', workDayKinds],
			['work_time_weeks', workWeekStatuses],
		] as const) {
			const { rows } = await sql<{ def: string }>`SELECT pg_get_constraintdef(c.oid) AS def FROM pg_constraint c
				JOIN pg_class t ON t.oid = c.conrelid WHERE t.relname = ${table} AND c.contype = 'c'`.execute(api.owner);
			const definitions = rows.map((r) => r.def).join(' ');
			for (const value of values) assert.ok(definitions.includes(`'${value}'`), `${table} lacks ${value}`);
		}
	});
	it('lets only approvers set accounts and shows a person their own', async () => {
		const account = (userId: string, year = 2026) => ({
			op: 'PUT',
			table: 'work_time_accounts',
			id: uuid(),
			data: {
				user_id: userId,
				year,
				vacation_tenths: 250,
				carryover_vacation_tenths: 20,
				carryover_minutes: 90,
				starts_on: '2026-11-16',
				canton: 'ZH',
			},
		});
		assert.equal((await write([account(staff.id)], staff.token)).status, 403);
		assert.equal((await write([account(staff.id)], admin.token)).status, 200);
		assert.equal((await write([account(sub(admin.token))], admin.token)).status, 200);
		// One account per person and year.
		assert.notEqual((await write([account(staff.id)], admin.token)).status, 200);
		const wrong = account(staff.id, 2027);
		assert.equal((await write([{ ...wrong, data: { ...wrong.data, canton: 'XX' } }], admin.token)).status, 400);
		const visible = await inScope(api.db, { tenantId: admin.tenantId, userId: staff.id }, (tx) =>
			tx.selectFrom('work_time_accounts').select('userId').execute(),
		);
		assert.deepEqual(
			visible.map((r) => r.userId),
			[staff.id],
		);
	});

	it('keeps target times with the day they apply from and counts a change from the middle of the month', async () => {
		const target = (validFrom: string, minutes: number, id = uuid()) => ({
			op: 'PUT',
			table: 'employee_target_times',
			id,
			data: { user_id: staff.id, valid_from: validFrom, weekly_target_minutes: minutes },
		});
		// Only who manages the team sets target times, also not one's own.
		assert.equal((await write([target('2026-01-01', 2520)], staff.token)).status, 403);
		const change = target('2026-12-16', 2016);
		assert.equal((await write([target('2026-01-01', 2520), change], admin.token)).status, 200);
		// One entry per person and day, and never zero hours.
		assert.notEqual((await write([target('2026-12-16', 1680)], admin.token)).status, 200);
		assert.equal((await write([target('2026-12-20', 0)], admin.token)).status, 400);
		// The person reads their own entries; December counts full time to the 15th and 80 % from the 16th.
		const own = await inScope(api.db, { tenantId: admin.tenantId, userId: staff.id }, (tx) =>
			tx.selectFrom('employee_target_times').select(['validFrom', 'weeklyTargetMinutes']).execute(),
		);
		assert.equal(own.length, 2);
		assert.equal(monthTargetMinutes(2026, 12, new Map(), own), 11 * 504 + 12 * 403);
		// Another workspace neither sees nor changes them.
		const other = await api.administrator('target-other@example.ch', 'Andere Praxis');
		await write([{ ...change, op: 'PATCH', data: { weekly_target_minutes: 60 } }], other.token);
		// Someone who is not in that workspace gets no target time there.
		assert.equal((await write([target('2026-12-20', 2000)], other.token)).status, 400);
		const kept = await inScope(api.db, { tenantId: admin.tenantId, userId: staff.id }, (tx) =>
			tx.selectFrom('employee_target_times').select('weeklyTargetMinutes').where('id', '=', change.id).execute(),
		);
		assert.deepEqual(kept, [{ weeklyTargetMinutes: 2016 }]);
		const seen = await inScope(api.db, { tenantId: other.tenantId, userId: sub(other.token) }, (tx) =>
			tx.selectFrom('employee_target_times').select('id').execute(),
		);
		assert.equal(seen.length, 0);
	});
	it('stores optional one-shot stamp coordinates and rejects invalid values', async () => {
		const id = uuid();
		const other = await api.administrator('time-loc-other@example.ch', 'Andere Spitex Standort');
		const start = {
			op: 'PUT',
			table: 'work_time_blocks',
			id,
			data: {
				user_id: staff.id,
				date: '2026-12-08',
				starts_at: '2026-12-08T07:30:00.000Z',
				ends_at: null,
				kind: 'work',
				note: 'Start Tour',
				start_lat: 47.136812,
				start_lng: 7.246734,
				start_accuracy_m: 15,
			},
		};
		assert.equal((await write([start], staff.token)).status, 200);
		assert.equal(
			(
				await write(
					[
						{
							op: 'PATCH',
							table: 'work_time_blocks',
							id,
							data: {
								ends_at: '2026-12-08T12:00:00.000Z',
								end_lat: 47.141234,
								end_lng: 7.250987,
								end_accuracy_m: 22,
							},
						},
					],
					staff.token,
				)
			).status,
			200,
		);
		for (const userId of [staff.id, sub(admin.token)]) {
			const row = await inScope(api.db, { tenantId: admin.tenantId, userId }, (tx) =>
				tx
					.selectFrom('work_time_blocks')
					.select(['startLat', 'startLng', 'startAccuracyM', 'endLat', 'endLng', 'endAccuracyM'])
					.where('id', '=', id)
					.executeTakeFirstOrThrow(),
			);
			assert.deepEqual(row, {
				startLat: 47.136812,
				startLng: 7.246734,
				startAccuracyM: 15,
				endLat: 47.141234,
				endLng: 7.250987,
				endAccuracyM: 22,
			});
		}
		const foreign = await inScope(api.db, { tenantId: other.tenantId, userId: sub(other.token) }, (tx) =>
			tx.selectFrom('work_time_blocks').select('id').where('id', '=', id).execute(),
		);
		assert.equal(foreign.length, 0);

		const badCases = [
			{ start_lat: 91, start_lng: 7.2 },
			{ start_lat: 47.1, start_lng: 181 },
			{ start_lat: 47.1 },
			{ start_lng: 7.2 },
			{ start_accuracy_m: 10 },
			{ end_lat: -95, end_lng: 7.2 },
			{ end_accuracy_m: 10 },
		];
		for (const extra of badCases) {
			assert.equal(
				(
					await write(
						[{ ...block(staff.id, '2026-12-09'), data: { ...block(staff.id, '2026-12-09').data, ...extra } }],
						staff.token,
					)
				).status,
				400,
			);
		}
	});

	it('does not withdraw a week approved while the device was waiting to write', async () => {
		const pending = week(staff.id);
		pending.data.week_start = '2027-02-01';
		assert.equal((await write([pending], staff.token)).status, 200);
		const result = await duringChange(
			api.owner,
			(tx) =>
				tx
					.updateTable('work_time_weeks')
					.set({ status: 'approved', decidedBy: sub(admin.token), decidedAt: new Date() })
					.where('id', '=', pending.id)
					.execute(),
			() => write([{ op: 'DELETE', table: pending.table, id: pending.id }], staff.token),
		);
		assert.equal(result.status, 403);
		const saved = await api.owner
			.selectFrom('work_time_weeks')
			.select('status')
			.where('id', '=', pending.id)
			.executeTakeFirstOrThrow();
		assert.equal(saved.status, 'approved');
	});
});

describe('vacation approval', () => {
	const decide = (body: object, token = admin.token) => admin.browser.call('POST', '/time/vacations', { token, body });
	it('queues only personal requests and serializes competing approvals, then reverses booked days', async () => {
		const id = uuid();
		const data = {
			user_id: staff.id,
			starts_on: '2027-03-04',
			ends_on: '2027-03-08',
			starts_pm: true,
			ends_am: false,
			note: '',
			status: 'pending',
		};
		const put = { op: 'PUT', table: 'vacation_requests', id, data };
		assert.equal((await write([{ ...put, data: { ...data, status: 'approved' } }], staff.token)).status, 403);
		assert.equal((await write([put], staff.token)).status, 200);
		assert.equal((await write([put], staff.token)).status, 200);
		const notices = await api.owner
			.selectFrom('notifications')
			.selectAll()
			.where('tenantId', '=', admin.tenantId)
			.where('href', '=', '/time?view=vacations')
			.execute();
		assert.equal(notices.filter((n) => n.userId === sub(admin.token)).length, 1);
		const other = await api.administrator('vacation-other@example.ch', 'Other');
		const approve = { action: 'approve', id, revision: 1, confirm: false };
		assert.equal((await decide(approve, other.token)).status, 409);
		assert.equal((await decide(approve, staff.token)).status, 403);
		const results = await Promise.all([decide(approve), decide(approve)]);
		assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
		const days = () =>
			inScope(api.db, { tenantId: admin.tenantId, userId: staff.id }, (tx) =>
				tx.selectFrom('work_time_days').selectAll().where('vacationRequestId', '=', id).orderBy('date').execute(),
			);
		const rows = await days();
		assert.deepEqual(
			rows.map((r) => r.half),
			[true, false, false],
		);
		assert.equal((await write([{ table: 'work_time_days', id: rows[0].id, op: 'DELETE' }], staff.token)).status, 403);
		assert.equal((await decide({ action: 'cancel', id, revision: 2, reason: 'Changed dates' })).status, 200);
		assert.deepEqual(await days(), []);
	});
	it('keeps rejected and withdrawn requests out of payroll and refuses stale decisions', async () => {
		const data = {
			user_id: staff.id,
			starts_on: '2027-05-10',
			ends_on: '2027-05-11',
			starts_pm: false,
			ends_am: false,
			note: 'Sommer',
		};
		for (const action of ['withdraw', 'reject']) {
			const id = uuid(),
				put = { op: 'PUT', table: 'vacation_requests', id, data };
			assert.equal((await write([put], staff.token)).status, 200);
			assert.equal((await write([{ ...put, id: uuid() }], staff.token)).status, 409);
			assert.equal((await write([{ ...put, op: 'PATCH', data: { status: 'approved' } }], staff.token)).status, 403);
			if (action === 'withdraw') assert.equal((await decide({ action, id, revision: 1 })).status, 403);
			else assert.equal((await decide({ action, id, revision: 1, reason: ' ' })).status, 400);
			assert.equal(
				(
					await decide(
						{ action, id, revision: 1, reason: 'Verlegt' },
						action === 'withdraw' ? staff.token : admin.token,
					)
				).status,
				200,
			);
			assert.equal((await decide({ action: 'approve', id, revision: 1, confirm: false })).status, 409);
			const rows = await inScope(api.db, { tenantId: admin.tenantId, userId: staff.id }, (tx) =>
				tx.selectFrom('work_time_days').select('id').where('vacationRequestId', '=', id).execute(),
			);
			assert.deepEqual(rows, []);
		}
	});
	it('blocks a direct booking in a closed week atomically', async () => {
		const date = '2027-04-05';
		assert.equal(
			(
				await write(
					[{ ...week(staff.id), data: { user_id: staff.id, week_start: date, status: 'submitted' } }],
					staff.token,
				)
			).status,
			200,
		);
		const input = { userId: staff.id, startsOn: '2027-04-02', endsOn: date, startsPm: false, endsAm: false, note: '' };
		assert.equal((await decide({ action: 'direct', input, confirm: false })).status, 409);
		assert.equal(
			(await decide({ action: 'direct', input: { ...input, endsOn: input.startsOn }, confirm: false })).status,
			200,
		);
	});
	it('takes one entry per day and keeps days recorded twice before that editable', async () => {
		const date = '2027-06-02';
		const [first, second] = [uuid(), uuid()];
		const day = (id: string) => ({
			op: 'PUT',
			table: 'work_time_days',
			id,
			data: { user_id: staff.id, date, kind: 'work', half: false, note: '', extras: [] },
		});
		assert.equal((await write([day(first)], staff.token)).status, 200);
		assert.equal((await write([day(second)], staff.token)).status, 409);
		await api.owner
			.insertInto('work_time_days')
			.values({ id: second, tenantId: admin.tenantId, userId: staff.id, date, kind: 'work', half: false, extras: '[]' })
			.execute();
		const note = { op: 'PATCH', table: 'work_time_days', id: second, data: { note: 'Tour Nord' } };
		assert.equal((await write([note], staff.token)).status, 200);
		assert.equal((await write([{ op: 'DELETE', table: 'work_time_days', id: second }], staff.token)).status, 200);
	});
});
