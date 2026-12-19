import assert from 'node:assert/strict';
import { afterAll, beforeAll, it } from 'vitest';
import { capacityPlan } from '@clinks/contracts/spitex-capacity';
import { uuid } from '../../src/crypto.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
let office: Awaited<ReturnType<Api['administrator']>>, other: typeof office;
let lead: string, editor: string, approver: string, nurse: string;
const weekStart = '2026-11-23';
const read = (token: string, week = weekStart) =>
	api.client().call('GET', '/spitex/capacity?weekStart=' + week, { token });
const write = (token: string, change = {}) =>
	api.client().call('PUT', '/spitex/capacity', {
		token,
		body: { userId: nurse, revision: 0, weekStart, windows: [early], ...change },
	});
const early = { weekday: 1, startMinute: 480, endMinute: 720 };
const base = ['spitex.read', 'spitex.write', 'calendar.read', 'calendar.write'];
const idFor = async (email: string) =>
	(await api.owner.selectFrom('users').select('id').where('email', '=', email).executeTakeFirstOrThrow()).id;

beforeAll(async () => {
	api = await startApi();
	office = await api.administrator('admin-capacity@example.ch', 'Team A');
	other = await api.administrator('second-capacity@example.ch', 'Team B');
	lead = (await api.member(office, 'lead-capacity@example.ch', [...base, 'spitex.release'])).token;
	editor = (await api.member(office, 'editor-capacity@example.ch', base)).token;
	approver = (await api.member(office, 'time-capacity@example.ch', ['spitex.read', 'calendar.read', 'time.approve']))
		.token;
	await api.member(office, 'care-capacity@example.ch', ['spitex.own.read', 'time.track']);
	nurse = await idFor('care-capacity@example.ch');
	const tenantId = office.tenantId;
	await api.owner
		.insertInto('employee_target_times')
		.values([
			{ id: uuid(), tenantId, userId: nurse, validFrom: weekStart, weeklyTargetMinutes: 1800 },
			{ id: uuid(), tenantId, userId: nurse, validFrom: '2026-11-25', weeklyTargetMinutes: 1200 },
		])
		.execute();
	await api.owner
		.insertInto('work_time_days')
		.values({
			id: uuid(),
			tenantId,
			userId: nurse,
			date: '2026-11-24',
			kind: 'sick',
			half: true,
			note: 'Vertraulicher Grund',
			extras: '[]',
		})
		.execute();
});
afterAll(async () => {
	await api?.stop();
});

it('exposes only availability to planning, checks the team role and scopes members to the tenant', async () => {
	assert.equal((await read(editor)).status, 403);
	assert.equal((await write(editor)).status, 403);
	assert.equal((await write(approver)).status, 403);
	assert.equal((await read(approver)).status, 200);
	const r = await read(lead);
	assert.equal(r.status, 200);
	assert.doesNotMatch(JSON.stringify(r.body), /sick|Vertraulicher|extra|note|email|calendar\.|targetTimes/i);
	const person = capacityPlan.parse(r.body).people.find((p) => p.userId === nurse);
	assert.deepEqual(
		person?.days.map((d) => d.target),
		[360, 180, 240, 240, 240, 0, 0],
	);
	assert.deepEqual(person?.days[1], { date: '2026-11-24', target: 180, absence: 'half' });
	assert.deepEqual(person?.windows, []);
	assert.equal(person?.revision, 0);
	assert.ok(!JSON.stringify((await read(other.token)).body).includes(nurse));
	assert.equal((await write(other.token)).status, 404);
	assert.equal((await read(office.token, '2026-11-24')).status, 400);
	assert.equal((await write(lead, { windows: [early, early] })).status, 400);
	assert.equal((await write(lead, { windows: [{ ...early, note: 'Unzulässig' }] })).status, 400);
});

it('serializes concurrent changes including an emptied week without touching appointments or time', async () => {
	const response = await Promise.all([write(lead), write(office.token)]);
	assert.deepEqual(response.map((r) => r.status).sort(), [200, 409]);
	const person = (result: unknown) => capacityPlan.parse(result).people.find((p) => p.userId === nurse);
	const stored = person((await read(lead)).body);
	assert.deepEqual(stored?.windows, [early]);
	assert.equal(stored?.revision, 1);
	const next = person((await read(lead, '2026-11-30')).body);
	assert.deepEqual(next?.windows, []);
	const edits = await Promise.all([
		write(lead, { revision: 1, windows: [] }),
		write(office.token, { revision: 1, windows: [] }),
	]);
	assert.deepEqual(edits.map((r) => r.status).sort(), [200, 409]);
	assert.equal((await write(lead)).status, 409);
	const cleared = person((await read(lead)).body);
	assert.equal(cleared?.revision, 2);
	assert.deepEqual(cleared?.windows, []);
	assert.deepEqual(cleared?.days, stored?.days);
	const rows = await api.owner
		.selectFrom('audit')
		.select(['actorId'])
		.where('tenantId', '=', office.tenantId)
		.where('action', '=', 'spitex.windows.updated')
		.execute();
	assert.equal(rows.length, 2);
	assert.deepEqual(
		await api.owner.selectFrom('appointments').select('id').where('tenantId', '=', office.tenantId).execute(),
		[],
	);
	const entries = await api.owner
		.selectFrom('work_time_days')
		.select('note')
		.where('tenantId', '=', office.tenantId)
		.execute();
	assert.deepEqual(entries, [{ note: 'Vertraulicher Grund' }]);
});

it('rejects inactive staff, revoked roles and a missing module even with an existing token', async () => {
	const tenantId = office.tenantId;
	await api.owner
		.updateTable('memberships')
		.set({ status: 'inactive' })
		.where('tenantId', '=', tenantId)
		.where('userId', '=', nurse)
		.execute();
	assert.equal((await write(lead, { revision: 2 })).status, 404);
	assert.ok(!JSON.stringify((await read(lead)).body).includes(nurse));
	const caller = await idFor('lead-capacity@example.ch');
	const row = await api.owner
		.selectFrom('memberships')
		.select('roleId')
		.where('tenantId', '=', tenantId)
		.where('userId', '=', caller)
		.executeTakeFirstOrThrow();
	await api.owner.updateTable('roles').set({ permissions: base }).where('id', '=', row.roleId).execute();
	assert.equal((await read(lead)).status, 403);
	assert.equal((await write(lead)).status, 403);
	await api.owner
		.updateTable('tenants')
		.set({ enabledModules: ['physio'] })
		.where('id', '=', tenantId)
		.execute();
	assert.equal((await read(office.token)).status, 403);
	assert.equal((await write(office.token)).status, 403);
});
