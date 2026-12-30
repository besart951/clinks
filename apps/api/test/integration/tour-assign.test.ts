import { afterAll, beforeAll, it, expect } from 'vitest';
import { availability } from '@clinks/contracts/tour';
import type { AppointmentId } from '@clinks/domain/ids';
import { findPlacement } from '@clinks/domain/tour-slots';
import { uuid } from '../../src/crypto.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
let office: Awaited<ReturnType<Api['administrator']>>, other: typeof office;
const weekStart = '2026-11-23';
const rights = ['spitex.read', 'spitex.write', 'calendar.read', 'calendar.write'];
type Staff = { id: string; token: string };
let a: Staff, b: Staff, lead: Staff, away: Staff;
const call = (method: string, path: string, body?: object, token = office.token) =>
	api.client().call(method, path, { body, token });
/** What the plan shows for a visit at its own time: null when the person is not free for all of it. */
async function preview(id: string, day: number, person: Staff) {
	const date = '2026-11-' + day;
	const slots = availability.parse((await call('GET', '/spitex/tour/slots?date=' + date, undefined, lead.token)).body);
	const { startsAt, endsAt, revision } = await stored(id);
	const start = startsAt.toISOString();
	const target = startsAt.getUTCHours() * 60 + startsAt.getUTCMinutes() + 60;
	const visit = { id: id as AppointmentId, start, end: endsAt.toISOString(), revision, arrivalWindow: null };
	return { date, target, expected: findPlacement([visit], target, person.id, slots) };
}
const assign = (command: object, token = lead.token) => call('POST', '/spitex/tour/assign', command, token);
const at = (day: number, time: string) => '2026-11-' + day + 'T' + time + ':00+01:00';
async function member(name: string, permissions = ['spitex.own.read', 'time.track']) {
	const email = 'assign-' + name + '@example.ch';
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
const saveWeek = (person: Staff, revision = 0, hours = windows) =>
	call('PUT', '/spitex/capacity', { weekStart, userId: person.id, windows: hours, revision });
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
	office = await api.administrator('office-assign@example.ch', 'Spitex A');
	other = await api.administrator('other-assign@example.ch', 'Spitex B');
	lead = await member('lead', [...rights, 'spitex.release']);
	a = await member('a');
	b = await member('b');
	away = await member('away');
	for (const p of [a, b, away]) expect((await saveWeek(p)).status).toBe(200);
}, 30000);
afterAll(async () => {
	await api?.stop();
});

it('refuses other tenants and people without the right to plan, and changes only the one visit', async () => {
	const id = await visit(23),
		before = await stored(id),
		unrelated = await visit(23);
	const command = await preview(id, 23, a);
	expect(command.expected).not.toBeNull();
	expect((await assign(command, a.token)).status).toBe(403);
	expect((await assign(command, other.token)).status).toBe(409);
	expect(await stored(id)).toEqual(before);
	expect((await assign(command)).status).toBe(200);
	expect(await stored(id)).toEqual({ ...before, revision: 2, assigneeId: a.id });
	expect(await stored(unrelated)).toEqual(before);
	expect((await assign(command)).status).toBe(409);
	const logs = await api.owner.selectFrom('audit').select(['actorId', 'action']).where('target', '=', id).execute();
	expect(logs).toEqual([{ action: 'appointment.updated', actorId: lead.id }]);
});

it('rechecks an absence, an online appointment buffer and changed working hours after the preview', async () => {
	const id = await visit(24),
		original = await stored(id);
	const [forA, forB, forAway] = [await preview(id, 24, a), await preview(id, 24, b), await preview(id, 24, away)];
	for (const command of [forA, forB, forAway]) expect(command.expected).not.toBeNull();
	expect((await absent(away, '2026-11-24', false)).status).toBe(200);
	expect((await assign(forAway)).status).toBe(409);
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
	expect((await preview(id, 24, a)).expected).toBeNull();
	expect((await assign(forA)).status).toBe(409);
	expect((await saveWeek(b, 1, [])).status).toBe(200);
	expect((await assign(forB)).status).toBe(409);
	expect(await stored(id)).toEqual(original);
});

it('prevents two different overlapping visits from being confirmed for one person concurrently', async () => {
	const first = await visit(25),
		second = await visit(25, '10:50', '11:30');
	const commands = [await preview(first, 25, a), await preview(second, 25, a)];
	const results = await Promise.all(commands.map((command) => assign(command)));
	expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
	const state = await Promise.all([stored(first), stored(second)]);
	expect(state.filter((row) => row.assigneeId === a.id)).toHaveLength(1);
	expect(state.find((row) => row.assigneeId === null)?.revision).toBe(1);
});

it('leaves a visit with a running reserve to the reserve', async () => {
	const id = await visit(26);
	const command = await preview(id, 26, a);
	const reserve = { revision: 1, userIds: [a.id, b.id] };
	expect((await call('PUT', '/spitex/visits/' + id + '/reserve', reserve)).status).toBe(200);
	const current = await preview(id, 26, a);
	expect((await assign(command)).status).toBe(409);
	expect((await assign(current)).status).toBe(409);
	expect(await stored(id)).toMatchObject({ assigneeId: null, reserveState: 'open' });
});
