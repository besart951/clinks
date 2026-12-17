import { expect, it, beforeAll, afterAll } from 'vitest';
import { inScope } from '@clinks/db/scope';
import { uuid } from '../../src/crypto.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
let planner: Awaited<ReturnType<Api['administrator']>>;
let outsider: typeof planner;
let first: { id: string; token: string };
let second: typeof first;

async function nurse(email: string) {
	const { token } = await api.member(planner, email, ['spitex.own.read']);
	const { id } = await api.owner.selectFrom('users').select('id').where('email', '=', email).executeTakeFirstOrThrow();
	return { id, token };
}
beforeAll(async () => {
	api = await startApi();
	planner = await api.administrator('queue-lead@example.ch', 'Spitex A');
	outsider = await api.administrator('queue-other@example.ch', 'Spitex B');
	first = await nurse('queue-first@example.ch');
	second = await nurse('queue-second@example.ch');
});
afterAll(async () => {
	await api?.stop();
});

async function visit() {
	const id = uuid();
	await api.owner
		.insertInto('appointments')
		.values({
			id,
			tenantId: planner.tenantId,
			kind: 'spitex',
			title: 'Pflege',
			status: 'planned',
			assigneeId: null,
			partyId: null,
			startsAt: '2030-03-04T09:00:00Z',
			endsAt: '2030-03-04T09:30:00Z',
			seriesId: null,
			service: null,
			arrivalWindow: null,
			billedInvoiceId: null,
			reserveState: 'open',
		})
		.execute();
	await api.owner
		.insertInto('spitexVisitReserves')
		.values({ id, tenantId: planner.tenantId, sourceLabel: 'Springer 2' })
		.execute();
	return '/spitex/visits/' + id + '/reserve';
}
const call = (method: string, url: string, body?: object, token = planner.token) =>
	api.client().call(method, url, { token, body });
it('keeps candidate information planner-only and gives no appointment access to a reserve', async () => {
	const url = await visit();
	const view = await call('GET', url);
	expect(view.status).toBe(200);
	expect(view.body).toMatchObject({
		sourceLabel: 'Springer 2',
		candidates: [],
		eligibleUserIds: expect.arrayContaining([first.id, second.id]),
	});
	const saved = await call('PUT', url, { revision: 1, userIds: [first.id, second.id] });
	expect(saved.body.candidates).toEqual([
		{ userId: first.id, status: 'pending' },
		{ userId: second.id, status: 'pending' },
	]);
	const id = url.split('/')[3];
	expect((await call('GET', url, undefined, first.token)).status).toBe(403);
	expect((await call('GET', url, undefined, outsider.token)).status).toBe(404);
	expect((await call('POST', url + '/confirm', { revision: 2, userId: first.id }, first.token)).status).toBe(403);
	await inScope(api.db, { userId: first.id, tenantId: planner.tenantId }, async (tx) => {
		expect(await tx.selectFrom('appointments').select('id').where('id', '=', id).execute()).toEqual([]);
		expect(
			await tx.selectFrom('spitexReserveCandidates').select('id').where('appointmentId', '=', id).execute(),
		).toEqual([]);
	});
	const direct = await call('POST', '/sync/write', {
		ops: [{ op: 'PATCH', table: 'appointments', id, data: { assignee_id: second.id, reserve_state: 'confirmed' } }],
	});
	expect(direct.status).toBe(409);
	expect((await call('POST', url + '/confirm', { revision: 2, userId: second.id })).status).toBe(409);
	expect((await call('POST', url + '/decline', { revision: 2, userId: first.id })).body.revision).toBe(3);
	expect((await call('POST', url + '/decline', { revision: 2, userId: first.id })).body.revision).toBe(3);
	const result = await call('POST', url + '/confirm', { revision: 3, userId: second.id });
	expect(result.status).toBe(200);
	expect(result.body.confirmedUserId).toBe(second.id);
	const stored = await api.owner
		.selectFrom('appointments')
		.select(['assigneeId', 'reserveState', 'published'])
		.where('id', '=', id)
		.executeTakeFirst();
	expect(stored).toEqual({ assigneeId: second.id, reserveState: 'confirmed', published: false });
	await inScope(api.db, { userId: second.id, tenantId: planner.tenantId }, async (tx) => {
		expect(await tx.selectFrom('appointments').select('id').where('id', '=', id).execute()).toEqual([]);
	});
	const replay = await call('POST', url + '/confirm', { revision: 3, userId: second.id });
	expect(replay.body).toEqual(result.body);
	expect((await call('PUT', url, { revision: 4, userIds: [] })).body).toMatchObject({
		confirmedUserId: null,
		sourceLabel: 'Springer 2',
		candidates: [],
	});
});
it('serializes a simultaneous takeover and decline without double decisions or duplicate audit events', async () => {
	const url = await visit(),
		id = url.split('/')[3];
	await call('PUT', url, { revision: 1, userIds: [first.id, second.id] });
	const results = await Promise.all(
		['confirm', 'decline'].map((action) => call('POST', url + '/' + action, { revision: 2, userId: first.id })),
	);
	expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
	expect((await call('GET', url)).body.revision).toBe(3);
	const events = await api.owner
		.selectFrom('audit')
		.select('action')
		.where('target', '=', id)
		.where('action', 'in', ['spitex.reserve.decline', 'spitex.reserve.confirm'])
		.execute();
	expect(events).toHaveLength(1);
});
it('rejects foreign, inactive, platform and duplicated candidates without partially modifying the ordering', async () => {
	const url = await visit();
	const foreign = await api.owner
		.selectFrom('memberships')
		.select('userId')
		.where('tenantId', '=', outsider.tenantId)
		.executeTakeFirstOrThrow();
	const operator = await nurse('queue-platform@example.ch');
	await api.owner.updateTable('memberships').set({ platformAccess: true }).where('userId', '=', operator.id).execute();
	for (const userIds of [[foreign.userId], [operator.id], [first.id, first.id]])
		expect((await call('PUT', url, { revision: 1, userIds })).status).toBe(400);
	const inactive = await nurse('queue-inactive@example.ch');
	await call('PUT', url, { revision: 1, userIds: [inactive.id] });
	await api.owner.updateTable('memberships').set({ status: 'inactive' }).where('userId', '=', inactive.id).execute();
	expect((await call('POST', url + '/confirm', { revision: 2, userId: inactive.id })).status).toBe(400);
	expect((await call('POST', url + '/decline', { revision: 2, userId: inactive.id })).body.candidates).toEqual([
		{ userId: inactive.id, status: 'declined' },
	]);
});
it('limits a released visit to its confirmed nurse and reopens the queue when that nurse leaves', async () => {
	const leaving = await nurse('queue-leaving@example.ch');
	const backup = await nurse('queue-backup@example.ch');
	const url = await visit();
	const id = url.split('/')[3];
	const lead = await api.owner
		.selectFrom('users')
		.select('id')
		.where('email', '=', 'queue-lead@example.ch')
		.executeTakeFirstOrThrow();
	const membership = await api.owner
		.selectFrom('memberships')
		.select('id')
		.where('tenantId', '=', planner.tenantId)
		.where('userId', '=', leaving.id)
		.executeTakeFirstOrThrow();
	const visible = (userId: string) =>
		inScope(api.db, { tenantId: planner.tenantId, userId }, (tx) =>
			tx.selectFrom('appointments').select('id').where('id', '=', id).execute(),
		);
	const notices = (userId: string) =>
		api.owner
			.selectFrom('notifications')
			.select('id')
			.where('tenantId', '=', planner.tenantId)
			.where('userId', '=', userId)
			.where('kind', '=', 'plan')
			.execute();
	expect((await call('PUT', url, { revision: 1, userIds: [leaving.id, backup.id] })).status).toBe(200);
	expect(
		(
			await call('POST', '/sync/write', {
				ops: [
					{
						op: 'PUT',
						table: 'spitex_week_releases',
						id: uuid(),
						data: { week_start: '2030-03-04', released_by: lead.id },
					},
				],
			})
		).status,
	).toBe(200);
	expect(await visible(leaving.id)).toEqual([]);
	expect(await notices(leaving.id)).toEqual([]);
	const revision = (await call('GET', url)).body.revision;
	expect((await call('POST', url + '/confirm', { revision, userId: leaving.id })).status).toBe(200);
	expect((await call('POST', url + '/confirm', { revision, userId: leaving.id })).status).toBe(200);
	expect(await visible(leaving.id)).toEqual([{ id }]);
	expect(await notices(leaving.id)).toHaveLength(1);
	expect(await visible(backup.id)).toEqual([]);
	expect(await notices(backup.id)).toEqual([]);
	expect(
		(await call('POST', '/tenant/members/' + membership.id, { status: 'inactive', releaseVisits: true })).status,
	).toBe(204);
	const reopened = (await call('GET', url)).body;
	expect(reopened).toMatchObject({
		confirmedUserId: null,
		candidates: [
			{ userId: leaving.id, status: 'declined' },
			{ userId: backup.id, status: 'pending' },
		],
	});
	expect((await call('POST', url + '/confirm', { revision: reopened.revision, userId: backup.id })).status).toBe(200);
	expect(await visible(backup.id)).toEqual([{ id }]);
	expect(await notices(backup.id)).toHaveLength(1);
});

it('claims an unassigned visit exactly once and respects the first reserve candidate', async () => {
	const url = await visit();
	const claim = (revision: number, token = planner.token) => call('POST', url + '/claim', { revision }, token);
	expect((await claim(1, first.token)).status).toBe(403);
	expect((await claim(1, outsider.token)).status).toBe(404);
	expect((await call('PUT', url, { revision: 1, userIds: [first.id] })).status).toBe(200);
	expect((await claim(2)).status).toBe(409);
	expect((await call('PUT', url, { revision: 2, userIds: [] })).status).toBe(200);
	expect((await claim(1)).status).toBe(409);
	const result = await Promise.all([claim(3), claim(3)]);
	expect(result.map((r) => r.status).sort()).toEqual([200, 409]);
	const { assigneeId } = await api.owner
		.selectFrom('appointments')
		.select('assigneeId')
		.where('id', '=', url.split('/')[3])
		.executeTakeFirstOrThrow();
	const me = await planner.browser.call('GET', '/me', { token: planner.token });
	expect(assigneeId).toBe(me.body.user.id);
});
