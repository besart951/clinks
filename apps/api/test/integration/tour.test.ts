import { beforeAll, afterAll, it, expect } from 'vitest';
import { availability, planResult } from '@clinks/contracts/tour';
import { findPlacement } from '@clinks/domain/tour-slots';
import type { AppointmentId } from '@clinks/domain/ids';
import { uuid } from '../../src/crypto.ts';
import { startApi, type Api } from './harness.ts';
import { personPartyOps } from './fixtures.ts';

let api: Api;
let office: Awaited<ReturnType<Api['administrator']>>;
let userId: string, worker: string;
const from = '2030-01-07';
const client = personPartyOps({ email: 'tour-client@example.ch' });
const call = (path: string, body?: object, token = office.token) =>
	api.client().call(body ? 'POST' : 'GET', '/spitex/tour/' + path, { body, token });
const plan = (changes: object[], token: string | null = null) =>
	call('plan', { partyId: client.id, from, changes, token });
const need = {
	id: uuid(),
	single: false,
	revision: 0,
	values: {
		title: 'Morgen',
		durationMinutes: 30,
		startsOn: from,
		endsOn: '2030-01-10',
		weekdays: [1, 2, 3],
		intervalDays: null,
		intervalWeeks: 1,
		startTime: '08:00',
		arrivalWindow: { from: '07:30', to: '08:30' },
		notes: '',
		service: 'basic_care',
	},
};
function visits() {
	return api.owner.selectFrom('appointments').selectAll().where('seriesId', '=', need.id).orderBy('startsAt').execute();
}
beforeAll(async () => {
	api = await startApi();
	office = await api.administrator('tour-office@example.ch', 'Spitex Tour');
	const email = 'tour-a@example.ch';
	worker = (await api.member(office, email, ['spitex.own.read'])).token;
	userId = (await api.owner.selectFrom('users').select('id').where('email', '=', email).executeTakeFirstOrThrow()).id;
	const result = await api.client().call('POST', '/sync/write', {
		token: office.token,
		body: {
			ops: [
				...client.ops,
				{
					op: 'PUT',
					table: 'party_roles',
					id: uuid(),
					data: { party_id: client.id, role: 'client', status: 'active' },
				},
			],
		},
	});
	expect(result.status).toBe(200);
});
afterAll(async () => {
	await api?.stop();
});
it('checks permissions and rechecks the selected visit and its window before assigning', async () => {
	const path = 'slots?date=' + from;
	expect((await call(path, undefined, worker)).status).toBe(403);
	const preview = planResult.parse((await plan([need])).body);
	expect(preview.created).toBe(3);
	expect(await visits()).toHaveLength(0);
	const created = await plan([need], preview.token);
	expect(created.body).toEqual(preview);
	const [row] = await visits();
	const visit = {
		id: row.id as AppointmentId,
		revision: 1,
		start: row.startsAt.toISOString(),
		end: row.endsAt.toISOString(),
		arrivalWindow: row.arrivalWindow,
	};
	const slots = async () => availability.parse((await call(path)).body);
	const expected = findPlacement([visit], 900, userId, await slots());
	expect(expected?.minutes).toBe(900);
	const assign = { date: from, target: 900, expected, confirmed: false };
	const change = { ...need, revision: 1, values: { ...need.values, title: 'Neu', weekdays: [1, 2, 4] } };
	const before = planResult.parse((await plan([change])).body);
	await api.owner
		.insertInto('appointments')
		.values({
			id: uuid(),
			kind: 'meeting',
			title: 'Sitzung',
			tenantId: office.tenantId,
			assigneeId: userId,
			partyId: null,
			seriesId: null,
			service: null,
			billedInvoiceId: null,
			arrivalWindow: null,
			status: 'planned',
			startsAt: '2030-01-07T14:00:00Z',
			endsAt: '2030-01-07T15:00:00Z',
		})
		.execute();
	expect((await call('assign', assign)).status).toBe(409);
	const outside = findPlacement([visit], 1320, userId, await slots());
	expect(outside?.outside).toBe(true);
	expect((await call('assign', { ...assign, expected: outside })).status).toBe(409);
	const confirm = { ...assign, target: 1320, expected: outside, confirmed: false };
	expect((await call('assign', confirm, worker)).status).toBe(403);
	const results = await Promise.all([call('assign', confirm), call('assign', confirm)]);
	expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
	expect((await plan([change], before.token)).status).toBe(409);
	const updated = planResult.parse((await plan([change])).body);
	expect(updated).toMatchObject({ created: 1, removed: 1, updated: 1, protected: 1 });
	expect((await plan([change], updated.token)).status).toBe(200);
	const rows = await visits();
	expect(rows.map((r) => r.status)).toEqual(['planned', 'planned', 'cancelled', 'planned']);
	expect(rows[0]).toMatchObject({
		id: row.id,
		assigneeId: userId,
		title: 'Morgen',
		preferredTimes: { start: visit.start, end: visit.end },
	});
	expect(rows[0].startsAt.toISOString()).toBe(outside?.start);
	const restore = { ...need, revision: 2 };
	const again = planResult.parse((await plan([restore])).body);
	expect((await plan([restore], again.token)).status).toBe(200);
	expect((await visits()).map((r) => r.id)).toEqual(rows.map((r) => r.id));
});

it('keeps duration-only needs open, saves one and week overrides, then protects them from series changes', async () => {
	const id = uuid();
	const original = {
		...need,
		id,
		values: { ...need.values, endsOn: '2030-01-16', arrivalWindow: null, durationOnly: true, startTime: '12:00' },
	};
	const list = () =>
		api.owner.selectFrom('appointments').selectAll().where('seriesId', '=', id).orderBy('startsAt').execute();
	async function apply(change: object) {
		const preview = planResult.parse((await plan([change])).body);
		expect((await plan([change], preview.token)).status).toBe(200);
		return preview;
	}
	expect((await apply(original)).created).toBe(6);
	const [first] = await list();
	expect(first).toMatchObject({ assigneeId: null, durationOnly: true });
	const values = { ...original.values, durationMinutes: 45 };
	expect((await apply({ id: first.id, revision: 1, single: true, values: { ...values, endsOn: from } })).updated).toBe(
		1,
	);
	expect(
		await apply({ ...original, revision: 1, weekOnly: true, values: { ...values, durationMinutes: 60 } }),
	).toMatchObject({ updated: 2, protected: 1 });
	expect(await apply({ ...original, revision: 1, values: { ...values, durationMinutes: 90 } })).toMatchObject({
		updated: 3,
		protected: 3,
	});
	const rows = await list();
	expect(rows[0].id).toBe(first.id);
	expect(rows.map((v) => (v.endsAt.getTime() - v.startsAt.getTime()) / 60000)).toEqual([45, 60, 60, 90, 90, 90]);
});

it('extends weekly treatments once across a timezone change and preserves protected visits on withdrawal', async () => {
	const id = uuid();
	const rule = {
		...need,
		id,
		values: { ...need.values, weekdays: [1], endsOn: '2030-04-09', weeklyPlan: { until: null } },
	};
	const list = () =>
		api.owner.selectFrom('appointments').selectAll().where('seriesId', '=', id).orderBy('startsAt').execute();
	const preview = planResult.parse((await plan([rule])).body);
	expect(preview.created).toBe(14);
	expect((await plan([rule], preview.token)).status).toBe(200);
	expect(await list()).toHaveLength(14);
	expect((await call('week', { date: '2030-06-03' }, worker)).status).toBe(403);
	const other = await api.administrator('other-weekly@example.ch', 'Other');
	expect((await call('week', { date: '2030-06-03' }, other.token)).body).toEqual({ created: 0 });
	const next = await Promise.all([call('week', { date: '2030-06-03' }), call('week', { date: '2030-06-03' })]);
	expect(next.map((r) => r.body.created).sort()).toEqual([0, 1]);
	const visits = await list();
	expect(visits[0].startsAt.toISOString()).toContain('T07:00');
	expect(visits.at(-1)!.startsAt.toISOString()).toContain('T06:00');
	const now = new Date('2030-02-05T02:00:00Z');
	expect(await api.checkWeeklyPlans(now)).toBeGreaterThan(0);
	expect(await api.checkWeeklyPlans(now)).toBe(0);
	const stop = { id, revision: 1, single: false, values: null };
	const before = planResult.parse((await plan([stop])).body);
	await api.owner
		.updateTable('appointments')
		.set({ assigneeId: userId, revision: 2 })
		.where('id', '=', visits[0].id)
		.execute();
	expect((await plan([stop], before.token)).status).toBe(409);
	const after = planResult.parse((await plan([stop])).body);
	expect(after.protectedVisits).toMatchObject([{ id: visits[0].id, assigneeId: userId }]);
	expect((await plan([stop], after.token)).status).toBe(200);
	expect((await list()).filter((v) => v.status !== 'cancelled')).toHaveLength(1);
	expect((await call('week', { date: '2030-07-01' })).body).toEqual({ created: 0 });
});
