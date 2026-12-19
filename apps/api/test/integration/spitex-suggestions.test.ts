import { afterAll, beforeAll, it, expect } from 'vitest';
import { suggestionList } from '@clinks/contracts/spitex-suggestions';
import { uuid } from '../../src/crypto.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
let office: Awaited<ReturnType<Api['administrator']>>, other: typeof office;
const weekStart = '2026-11-23';
const rights = ['spitex.read', 'spitex.write', 'calendar.read', 'calendar.write'];
type Staff = { id: string; token: string };
let a: Staff, b: Staff, lead: Staff, editor: Staff, away: Staff;
const route = (id: string) => '/spitex/visits/' + id + '/suggestions';
const call = (method: string, path: string, body?: object, token = office.token) =>
	api.client().call(method, path, { body, token });
const list = async (id: string) => suggestionList.parse((await call('GET', route(id), undefined, lead.token)).body);
const assign = (id: string, person: Staff, extra = {}, token = lead.token) =>
	call('POST', route(id), { userId: person.id, revision: 1, windowRevisions: [1], ...extra }, token);
const at = (day: number, time: string) => '2026-11-' + day + 'T' + time + ':00+01:00';
async function member(name: string, permissions = ['spitex.own.read', 'time.track']) {
	const email = 'suggest-' + name + '@example.ch';
	const { token } = await api.member(office, email, permissions);
	const { id } = await api.owner.selectFrom('users').select('id').where('email', '=', email).executeTakeFirstOrThrow();
	return { id, token };
}
async function visit(day: number, from = '10:00', to = '11:00', person?: Staff) {
	const id = uuid();
	await api.owner
		.insertInto('appointments')
		.values({
			id,
			tenantId: office.tenantId,
			title: 'Private Angaben',
			notes: 'Nur intern',
			kind: person ? 'meeting' : 'spitex',
			status: 'planned',
			startsAt: at(day, from),
			endsAt: at(day, to),
			assigneeId: person?.id ?? null,
			partyId: null,
			seriesId: null,
			service: null,
			arrivalWindow: null,
			billedInvoiceId: null,
		})
		.execute();
	return id;
}
const stored = (id: string) =>
	api.owner
		.selectFrom('appointments')
		.select(['revision', 'assigneeId', 'reserveState', 'startsAt', 'endsAt'])
		.where('id', '=', id)
		.executeTakeFirstOrThrow();
const windows = Array.from({ length: 7 }, (_, i) => ({ weekday: i + 1, startMinute: 420, endMinute: 1200 }));
const saveWeek = (person: Staff, revision = 0) =>
	call('PUT', '/spitex/capacity', { weekStart, userId: person.id, windows, revision });
function absent(person: Staff, date: string, half: boolean) {
	return call(
		'POST',
		'/sync/write',
		{
			ops: [
				{
					id: uuid(),
					op: 'PUT',
					table: 'work_time_days',
					data: { date, user_id: person.id, half, kind: 'sick', note: 'Vertraulicher Grund', extras: [] },
				},
			],
		},
		person.token,
	);
}
beforeAll(async () => {
	api = await startApi();
	office = await api.administrator('office-suggest@example.ch', 'Spitex A');
	other = await api.administrator('other-suggest@example.ch', 'Spitex B');
	lead = await member('lead', [...rights, 'spitex.release']);
	editor = await member('editor', rights);
	a = await member('a');
	b = await member('b');
	away = await member('away');
	for (const p of [a, b, away]) expect((await saveWeek(p)).status).toBe(200);
	expect((await absent(away, weekStart, false)).status).toBe(200);
}, 30000);
afterAll(async () => {
	await api?.stop();
});

it('offers only a full gap to a planner, keeps absence details private and changes only that one visit', async () => {
	const id = await visit(23),
		before = await stored(id);
	const adjacent = await visit(23, '09:00', '10:00', a);
	await visit(23, '11:00', '11:30', a);
	await visit(23, '10:59', '12:00', b);
	const unrelated = await visit(23);
	const result = await call('GET', route(id), undefined, lead.token);
	expect(result.status).toBe(200);
	expect(result.body).toEqual({
		revision: 1,
		timeZone: 'Europe/Zurich',
		reserve: false,
		people: [{ userId: a.id, planned: 90, windowRevisions: [1] }],
	});
	expect(await stored(id)).toEqual(before);
	expect((await call('GET', route(adjacent))).status).toBe(404);
	for (const token of [a.token, editor.token]) {
		expect((await call('GET', route(id), undefined, token)).status).toBe(403);
		expect((await assign(id, a, {}, token)).status).toBe(403);
	}
	expect((await call('GET', route(id), undefined, other.token)).status).toBe(404);
	expect((await assign(id, a, {}, other.token)).status).toBe(404);
	expect((await assign(id, b)).status).toBe(409);
	expect((await assign(id, away)).status).toBe(409);
	expect((await assign(id, lead)).status).toBe(409);
	expect((await assign(id, a, { startsAt: at(23, '09:00') })).status).toBe(400);
	expect((await assign(id, a)).body).toEqual({ revision: 2 });
	expect(await stored(id)).toEqual({ ...before, revision: 2, assigneeId: a.id });
	expect(await stored(unrelated)).toEqual(before);
	expect((await assign(id, a)).status).toBe(409);
	expect((await call('GET', route(id))).status).toBe(409);
	const logs = await api.owner.selectFrom('audit').select(['actorId', 'action']).where('target', '=', id).execute();
	expect(logs).toEqual([{ action: 'spitex.reserve.claim', actorId: lead.id }]);
});

it('rechecks a calendar change, an absence, a stale revision and an online appointment buffer', async () => {
	const id = await visit(24);
	const original = await stored(id);
	expect((await list(id)).people).toHaveLength(3);
	await visit(24, '09:45', '10:01', b);
	expect((await assign(id, b)).status).toBe(409);
	expect((await absent(away, '2026-11-24', true)).status).toBe(200);
	expect((await assign(id, away)).status).toBe(409);
	expect((await assign(id, a, { revision: 4 })).status).toBe(409);
	expect((await assign(id, a, { windowRevisions: [3] })).status).toBe(409);
	const online = await visit(24, '09:00', '10:00', a);
	await api.owner
		.insertInto('auth.bookingSlotReservations')
		.values({
			id: uuid(),
			tenantId: office.tenantId,
			appointmentId: online,
			assigneeId: a.id,
			effectiveStart: new Date(at(24, '09:00')),
			effectiveEnd: new Date(at(24, '10:10')),
		})
		.execute();
	expect((await list(id)).people).toEqual([]);
	expect((await assign(id, a)).status).toBe(409);
	expect(await stored(id)).toEqual(original);
});

it('prevents two different overlapping visits from being confirmed for one person concurrently', async () => {
	const first = await visit(25),
		second = await visit(25, '10:50', '11:30');
	const results = await Promise.all([assign(first, a), assign(second, a)]);
	expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
	const state = await Promise.all([stored(first), stored(second)]);
	expect(state.filter((row) => row.assigneeId === a.id)).toHaveLength(1);
	expect(state.find((row) => row.assigneeId === null)?.revision).toBe(1);
});

it('neither skips a busy first reserve nor assigns a candidate who has declined', async () => {
	const id = await visit(26),
		reserve = '/spitex/visits/' + id + '/reserve';
	expect((await call('PUT', reserve, { revision: 1, userIds: [a.id, b.id] })).status).toBe(200);
	expect((await list(id)).people.map((p) => p.userId)).toEqual([a.id]);
	await visit(26, '10:10', '10:20', a);
	expect(await list(id)).toMatchObject({ reserve: true, people: [] });
	expect((await assign(id, b, { revision: 2 })).status).toBe(409);
	expect((await call('POST', reserve + '/decline', { revision: 2, userId: a.id })).status).toBe(200);
	expect((await list(id)).people.map((p) => p.userId)).toEqual([b.id]);
	expect((await assign(id, b, { revision: 2 })).status).toBe(409);
	expect((await assign(id, b, { revision: 3 })).status).toBe(200);
	expect(await stored(id)).toMatchObject({ revision: 4, assigneeId: b.id, reserveState: 'confirmed' });
	expect((await call('GET', reserve)).body.candidates).toEqual([
		{ userId: a.id, status: 'declined' },
		{ userId: b.id, status: 'confirmed' },
	]);
});

it('rejects changed working hours, an inactive candidate, revoked permission and a disabled module', async () => {
	const id = await visit(27),
		original = await stored(id);
	expect((await list(id)).people).toHaveLength(3);
	expect((await saveWeek(a, 1)).status).toBe(200);
	expect((await assign(id, a)).status).toBe(409);
	await api.owner.updateTable('memberships').set({ status: 'inactive' }).where('userId', '=', b.id).execute();
	expect((await assign(id, b)).status).toBe(409);
	const { roleId } = await api.owner
		.selectFrom('memberships')
		.select('roleId')
		.where('userId', '=', lead.id)
		.executeTakeFirstOrThrow();
	await api.owner.updateTable('roles').set({ permissions: rights }).where('id', '=', roleId).execute();
	expect((await assign(id, a, { windowRevisions: [2] })).status).toBe(403);
	expect((await call('GET', route(id), undefined, lead.token)).status).toBe(403);
	await api.owner
		.updateTable('tenants')
		.set({ enabledModules: ['physio'] })
		.where('id', '=', office.tenantId)
		.execute();
	expect((await assign(id, a, { windowRevisions: [2] }, office.token)).status).toBe(403);
	expect(await stored(id)).toEqual(original);
});
