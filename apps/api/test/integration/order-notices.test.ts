import assert from 'node:assert/strict';
import { afterAll, beforeAll, it } from 'vitest';
import { inScope } from '@clinks/db/scope';
import { addDays } from '@clinks/domain/dates';
import { calendarDateIn } from '@clinks/domain/zoned-day';
import { orderNoticeKey } from '@clinks/domain/order-notice';
import { uuid } from '../../src/crypto.ts';
import { checkOrderNotices } from '../../src/services/spitex/order-notices.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
beforeAll(async () => {
	api = await startApi();
});
afterAll(async () => {
	await api?.stop();
});

async function workspace(name: string, until: string) {
	const { token, tenantId, browser } = await api.administrator(name + '@example.ch', name);
	const { userId } = await api.owner
		.selectFrom('memberships')
		.select('userId')
		.where('tenantId', '=', tenantId)
		.executeTakeFirstOrThrow();
	const partyId = uuid();
	const id = uuid();
	await api.owner
		.insertInto('parties')
		.values({ id: partyId, tenantId, kind: 'person', displayName: 'Privater Testname' })
		.execute();
	await api.owner
		.insertInto('party_roles')
		.values({ id: uuid(), tenantId, partyId, role: 'client', status: 'active' })
		.execute();
	const order = {
		id,
		tenantId,
		partyId,
		doctor: 'Testname',
		diagnoses: 'privat',
		items: '[]',
		validFrom: addDays(until, -90),
		validUntil: until,
	};
	await api.owner.insertInto('care_orders').values(order).execute();
	return { tenantId, partyId, order, token, userId, browser };
}

const notices = (tenantId: string) =>
	api.owner.selectFrom('notifications').selectAll().where('tenantId', '=', tenantId).execute();
const deliver = (iso: string) => checkOrderNotices(api.db, new Date(iso));
const open = (token: string, id: string) => api.client().call('GET', '/spitex/order-notices/' + id, { token });

it('checks tenant midnight, catches up after a pause, deduplicates across workers and invalidates old dates', async () => {
	const a = await workspace('alpen', '2026-11-24');
	const b = await workspace('biel', '2026-11-24');
	await api.owner.updateTable('tenants').set({ timeZone: 'America/New_York' }).where('id', '=', b.tenantId).execute();
	assert.equal(await deliver('2026-10-24T21:59:59Z'), 0);
	const rounds = await Promise.all([deliver('2026-10-24T22:00:00Z'), deliver('2026-10-24T22:00:00Z')]);
	assert.equal(rounds[0] + rounds[1], 1);
	assert.equal((await notices(a.tenantId)).length, 1);
	assert.equal((await notices(b.tenantId)).length, 0);
	const next = await api.db
		.selectFrom('auth.orderReviewQueue')
		.select('checkAfter')
		.where('tenantId', '=', a.tenantId)
		.executeTakeFirstOrThrow();
	assert.equal(next.checkAfter.toISOString(), '2026-10-25T23:00:00.000Z');
	assert.equal(await deliver('2026-10-26T00:00:00Z'), 1);
	assert.equal(await deliver('2026-10-28T00:00:00Z'), 0);
	const [prior] = await notices(a.tenantId);
	assert.equal((await notices(b.tenantId)).length, 1);
	await api.owner.updateTable('care_orders').set({ validUntil: '2026-11-27' }).where('id', '=', a.order.id).execute();
	assert.equal(await deliver('2026-10-28T00:00:00Z'), 1);
	const current = await notices(a.tenantId);
	assert.equal(current.length, 1);
	assert.notEqual(current[0].id, prior.id);
	const successor = { ...a.order, id: uuid(), validFrom: '2026-11-28', validUntil: '2027-02-28' };
	await api.owner.insertInto('care_orders').values(successor).execute();
	assert.equal(await deliver('2026-10-29T00:00:00Z'), 0);
	assert.deepEqual(await notices(a.tenantId), []);
	assert.equal((await notices(b.tenantId)).length, 1);
	await api.owner.deleteFrom('care_orders').where('id', '=', successor.id).execute();
	assert.equal(await deliver('2026-10-30T00:00:00Z'), 0);
	assert.equal(await deliver('2026-11-30T00:00:00Z'), 0);
	assert.deepEqual(await notices(b.tenantId), []);
});

it('uses current planning rights, even with an older token, and never enqueues a push for a renewal', async () => {
	const now = new Date();
	const today = calendarDateIn(now.toISOString(), 'Europe/Zurich');
	const until = addDays(today, 16);
	const a = await workspace('office', until);
	const b = await workspace('paused', until);
	await api.owner.updateTable('party_roles').set({ status: 'paused' }).where('partyId', '=', b.partyId).execute();
	const employee = await api.signedUp('other-planner@example.ch');
	const roleId = uuid();
	const { id: userId } = await api.owner
		.selectFrom('users')
		.select('id')
		.where('email', '=', 'other-planner@example.ch')
		.executeTakeFirstOrThrow();
	await api.owner
		.insertInto('roles')
		.values({
			id: roleId,
			tenantId: a.tenantId,
			kind: 'custom',
			name: 'Planung',
			permissions: ['contacts.read', 'spitex.read', 'spitex.write'],
		})
		.execute();
	await api.owner.insertInto('memberships').values({ id: uuid(), tenantId: a.tenantId, userId, roleId }).execute();
	const employeeToken = (
		await employee.browser.call('POST', '/me/tenant', { token: employee.token, body: { tenantId: a.tenantId } })
	).body.accessToken;
	api.config.FCM_SERVICE_ACCOUNT = 'configured';
	const push = await a.browser.call('POST', '/me/push', {
		token: a.token,
		body: { token: 'synthetic-device-registration-planning-123456', login: false, activity: true },
	});
	assert.equal(push.status, 204);
	const run = () => checkOrderNotices(api.db, now);
	await run();
	assert.deepEqual(await notices(b.tenantId), []);
	const rows = (await notices(a.tenantId)).filter((n) => n.message.key === orderNoticeKey);
	assert.deepEqual(rows.map((n) => n.userId).sort(), [a.userId, userId].sort());
	assert.equal((await api.db.selectFrom('auth.pushQueue').select('id').execute()).length, 0);
	const mine = rows.find((n) => n.userId === a.userId)!;
	const theirs = rows.find((n) => n.userId === userId)!;
	assert.deepEqual(mine.message, { key: orderNoticeKey, params: {} });
	assert.equal(mine.href, '/notifications');
	assert.equal(mine.isRead, false);
	const write = (id: string, op: string, data: Record<string, unknown>) =>
		a.browser.call('POST', '/sync/write', {
			token: a.token,
			body: { ops: [{ op, table: 'notifications', id, data }] },
		});
	const forged = await write(uuid(), 'PUT', {
		user_id: a.userId,
		kind: 'plan',
		message: JSON.stringify(mine.message),
		href: mine.href,
		is_read: 0,
	});
	assert.equal(forged.status, 403);
	const read = await write(mine.id, 'PATCH', { is_read: 1 });
	assert.equal(read.status, 200);
	assert.equal((await notices(a.tenantId)).find((n) => n.id === mine.id)?.isRead, true);
	assert.equal((await notices(a.tenantId)).find((n) => n.id === theirs.id)?.isRead, false);
	assert.equal((await open(a.token, mine.id)).body.partyId, a.partyId);
	assert.equal((await open(employeeToken, theirs.id)).body.partyId, a.partyId);
	assert.equal((await open(a.token, theirs.id)).status, 404);
	assert.equal((await open(b.token, mine.id)).status, 404);
	const isolated = await inScope(api.db, { tenantId: b.tenantId, userId: null }, (tx) =>
		tx.selectFrom('auth.orderNotices').select('id').where('id', '=', mine.id).execute(),
	);
	assert.deepEqual(isolated, []);
	await api.owner
		.updateTable('roles')
		.set({ permissions: ['contacts.read', 'spitex.read'] })
		.where('id', '=', roleId)
		.execute();
	const denied = await open(employeeToken, theirs.id);
	assert.equal(denied.status, 403);
	assert(!JSON.stringify(denied.body).includes(a.partyId));
	await run();
	assert.deepEqual(
		(await notices(a.tenantId)).map((row) => row.id),
		[mine.id],
	);
	await api.owner
		.insertInto('care_orders')
		.values({ ...a.order, id: uuid(), validFrom: addDays(until, 1), validUntil: addDays(until, 60) })
		.execute();
	assert.equal((await open(a.token, mine.id)).status, 404);
	await run();
	assert.deepEqual(await notices(a.tenantId), []);
	// Check the positive control with a normal notification to the same registered device.
	await inScope(api.db, { tenantId: a.tenantId, userId: a.userId }, (tx) =>
		tx
			.insertInto('notifications')
			.values({
				id: uuid(),
				tenantId: a.tenantId,
				userId: a.userId,
				kind: 'plan',
				isRead: false,
				href: '/calendar',
				message: { key: 'test', params: {} },
			})
			.execute(),
	);
	assert.equal((await api.db.selectFrom('auth.pushQueue').select('id').execute()).length, 1);
});

it('skips a covered order from the start and reacts to gaps, module changes and archiving before the next daily review', async () => {
	const now = new Date();
	const until = addDays(calendarDateIn(now.toISOString(), 'Europe/Zurich'), 12);
	const a = await workspace('continuous', until);
	const next = { ...a.order, id: uuid(), validFrom: addDays(until, 1), validUntil: addDays(until, 64) };
	await api.owner.insertInto('care_orders').values(next).execute();
	const run = () => checkOrderNotices(api.db, now);
	const inbox = async () => (await notices(a.tenantId)).filter((n) => n.message.key === orderNoticeKey);
	await run();
	assert.deepEqual(await inbox(), []);
	const modules = async (enabledModules: string[]) =>
		api.owner.updateTable('tenants').set({ enabledModules }).where('id', '=', a.tenantId).execute();
	await modules([]);
	await api.owner
		.updateTable('care_orders')
		.set({ validFrom: addDays(until, 2) })
		.where('id', '=', next.id)
		.execute();
	await run();
	assert.deepEqual(await inbox(), []);
	await modules(['spitex']);
	await run();
	const sent = await inbox();
	assert.equal(sent.length, 1);
	await api.owner.updateTable('parties').set({ archived: true }).where('id', '=', a.partyId).execute();
	assert.equal((await open(a.token, sent[0].id)).status, 404);
	await run();
	assert.deepEqual(await inbox(), []);
	await api.owner.updateTable('parties').set({ archived: false }).where('id', '=', a.partyId).execute();
	await run();
	assert.deepEqual(await inbox(), [], 'never send the same reminder twice, even when a case returns');
});
