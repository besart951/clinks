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
	expect(expected?.minutes).toBe(510);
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
			startsAt: '2030-01-07T06:00:00Z',
			endsAt: '2030-01-07T09:00:00Z',
		})
		.execute();
	expect((await call('assign', assign)).status).toBe(409);
	const outside = findPlacement([visit], 900, userId, await slots());
	expect(outside?.outside).toBe(true);
	expect((await call('assign', { ...assign, expected: outside })).status).toBe(409);
	const confirm = { ...assign, expected: outside, confirmed: true };
	expect((await call('assign', confirm, worker)).status).toBe(403);
	const results = await Promise.all([call('assign', confirm), call('assign', confirm)]);
	expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
	expect((await plan([change], before.token)).status).toBe(409);
	const updated = planResult.parse((await plan([change])).body);
	expect(updated).toMatchObject({ created: 1, removed: 1, updated: 1, protected: 1 });
	expect((await plan([change], updated.token)).status).toBe(200);
	const rows = await visits();
	expect(rows.map((r) => r.status)).toEqual(['planned', 'planned', 'cancelled', 'planned']);
	expect(rows[0]).toMatchObject({ id: row.id, assigneeId: userId, title: 'Morgen' });
	const restore = { ...need, revision: 2 };
	const again = planResult.parse((await plan([restore])).body);
	expect((await plan([restore], again.token)).status).toBe(200);
	expect((await visits()).map((r) => r.id)).toEqual(rows.map((r) => r.id));
});
