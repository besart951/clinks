import { duringChange } from './concurrent-write.ts';
import { sendPushBatch } from '../../src/services/messaging/push-delivery.ts';
import assert from 'node:assert/strict';
import { it } from 'vitest';
import { uuid } from '../../src/crypto.ts';
import { startApi } from './harness.ts';
it('keeps messages private to the active tenant and the intended recipient', async () => {
	const api = await startApi();
	try {
		const admin = await api.administrator('manager@example.ch', 'Bern');
		const bob = await api.member(admin, 'bob@example.ch', ['time.track']);
		const colleague = await api.member(admin, 'eve@example.ch', ['time.track']);
		const other = await api.administrator('other@example.ch', 'Zürich');
		api.config.FCM_SERVICE_ACCOUNT = 'configured';
		const bobDevice = 'synthetic-registration-bob-device-123456';
		for (const [client, device] of [
			[bob, bobDevice],
			[colleague, 'synthetic-registration-other-12345678'],
			[other, 'synthetic-registration-other-tenant-12345678'],
		] as const) {
			const result = await client.browser.call('POST', '/me/push', {
				token: client.token,
				body: { token: device, activity: true, login: false },
			});
			assert.equal(result.status, 204);
		}
		const path = '/team/messages';
		const recipientId = (await bob.browser.call('GET', '/me', { token: bob.token })).body.user.id;
		const body = { id: uuid(), recipientId, appointmentId: null, body: 'Guten Morgen' };
		const send = () => admin.browser.call('POST', path, { token: admin.token, body });
		assert.equal((await send()).status, 200);
		assert.equal((await send()).body.length, 1);
		assert.equal(
			(
				await bob.browser.call('POST', '/me/push', {
					token: bob.token,
					body: { token: bobDevice, activity: true, login: false },
				})
			).status,
			204,
		);
		const sent: string[] = [];
		await sendPushBatch(
			{ db: api.db, secrets: api.services.secrets, now: () => new Date() },
			async (device, message) => {
				assert(!message.includes(body.body));
				sent.push(device);
				return 'sent';
			},
		);
		assert.deepEqual(sent, [bobDevice]);
		for (const { browser, token } of [other, colleague])
			assert.deepEqual((await browser.call('GET', path, { token })).body, []);
		const list = await bob.browser.call('GET', path, { token: bob.token });
		assert.equal(list.body[0].body, body.body);
		assert.equal(list.body[0].read, false);
		assert.equal(
			(await bob.browser.call('POST', path + '/read', { token: bob.token, body: { readId: body.id } })).body[0].read,
			true,
		);
		assert.equal(
			(await other.browser.call('POST', path, { token: other.token, body: { ...body, id: uuid() } })).status,
			403,
		);
		const authorId = list.body[0].authorId;
		const messages = Array.from({ length: 102 }, (_, i) => ({
			id: uuid(),
			tenantId: admin.tenantId,
			authorId,
			recipientId: null,
			appointmentId: null,
			body: 'Team ' + i,
			seen: [authorId],
		}));
		await api.owner.insertInto('teamMessages').values(messages).execute();
		const get = async (query: string) => (await bob.browser.call('GET', path + '?' + query, { token: bob.token })).body;
		const direct = await get('channel=direct&recipientId=' + authorId);
		assert.equal(direct.length, 1);
		assert.equal(direct[0].id, body.id);
		const first = await get('channel=team');
		assert.equal(first.length, 100);
		const more = await get('channel=team&beforeId=' + first.at(-1).id);
		assert.equal(more.length, 2);
		assert.deepEqual(new Set([...first, ...more].map((r) => r.id)), new Set(messages.map((r) => r.id)));
		assert.deepEqual(
			(
				await colleague.browser.call('GET', path + '?channel=direct&recipientId=' + authorId, {
					token: colleague.token,
				})
			).body,
			[],
		);
		assert.equal((await bob.browser.call('GET', path + '?channel=direct', { token: bob.token })).status, 400);
	} finally {
		await api.stop();
	}
}, 60000);

it('acknowledges a concurrent retry only for the same author, channel and text', async () => {
	const api = await startApi();
	try {
		const { browser, token, tenantId } = await api.administrator('retry@example.ch', 'Team Retry');
		const authorId = (await browser.call('GET', '/me', { token })).body.user.id;
		const input = { id: uuid(), recipientId: null, appointmentId: null, body: 'Noch offen' };
		const send = (body: unknown) => browser.call('POST', '/team/messages', { token, body });
		const retry = await duringChange(
			api.owner,
			(tx) =>
				tx
					.insertInto('teamMessages')
					.values({ ...input, tenantId, authorId, seen: [authorId] })
					.execute(),
			() => send(input),
		);
		assert.equal(retry.status, 200);
		assert.deepEqual(
			retry.body.map((message: { id: string }) => message.id),
			[input.id],
		);
		assert.equal((await send({ ...input, body: 'Andere Nachricht' })).status, 409);
		assert.equal((await send({ ...input, recipientId: authorId })).status, 409);
		assert.equal((await send({ ...input, id: uuid(), recipientId: authorId, appointmentId: uuid() })).status, 400);
	} finally {
		await api.stop();
	}
});
