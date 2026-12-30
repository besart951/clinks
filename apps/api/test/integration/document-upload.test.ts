import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { uuid } from '../../src/crypto.ts';
import { ObjectStore } from '../../src/adapters/documents/s3.ts';
import { startApi, type Api } from './harness.ts';
const store = new ObjectStore({ bucket: 'test', region: 'us-east-1', endpoint: 'https://store.invalid' });
const put = vi.spyOn(store, 'put').mockResolvedValue('object-a');
vi.spyOn(store, 'upload').mockResolvedValue('https://store.invalid/test');
vi.spyOn(store, 'inspect').mockResolvedValue({ size: 3, mimeType: 'text/plain', objectVersion: 'object-b' });
vi.spyOn(store, 'prefix').mockResolvedValue(Buffer.from('abc'));
vi.spyOn(store, 'read').mockResolvedValue(Buffer.from('abc'));
let api: Api;
let admin: Awaited<ReturnType<Api['administrator']>>;
let other: typeof admin;
let userId: string;
beforeAll(async () => {
	api = await startApi(undefined, { objects: store });
	admin = await api.administrator('admin542@example.ch', 'Dateien');
	other = await api.administrator('other542@example.ch', 'Andere Praxis');
	userId = (
		await api.owner
			.selectFrom('memberships')
			.select('userId')
			.where('tenantId', '=', admin.tenantId)
			.executeTakeFirstOrThrow()
	).userId;
});
afterAll(async () => {
	await api?.stop();
	store.client.destroy();
});
function write(id: string, ref: string, name = 'file.txt') {
	return admin.browser.call('POST', '/sync/write', {
		token: admin.token,
		body: {
			ops: [
				{
					op: 'PUT',
					table: 'documents',
					id,
					data: {
						name,
						mime_type: 'text/plain',
						data_url: ref,
						size: 3,
						targets: '[]',
						uploaded_by: userId,
					},
				},
			],
		},
	});
}
it('checks the active tenant and writer before returning a signed PUT', async () => {
	const reader = await api.member(admin, 'reader542@example.ch', ['documents.read']);
	const body = {
		name: 'Test.txt',
		tenantId: admin.tenantId,
		size: 3,
		mimeType: 'text/plain',
		checksum: Buffer.alloc(32).toString('base64'),
	};
	const path = '/documents/' + uuid() + '/upload';
	for (const actor of [reader, other]) {
		expect((await actor.browser.call('POST', path, { token: actor.token, body })).status).toBe(403);
	}
	expect((await admin.browser.call('POST', path, { token: admin.token, body })).status).toBe(200);
	expect(
		(await admin.browser.call('POST', path, { token: admin.token, body: { ...body, size: 1000001 } })).status,
	).toBe(400);
});
it('rejects disguised files, accounts for retained versions, isolates trash and checks both paths at commit', async () => {
	await api.owner.updateTable('tenants').set({ documentQuotaBytes: '6' }).where('id', '=', admin.tenantId).execute();
	const first = uuid(),
		second = uuid(),
		third = uuid(),
		data = 'data:text/plain;base64,YWJj';
	expect((await write(uuid(), data, 'bad.exe')).status).toBe(400);
	expect((await write(uuid(), data, 'bad.pdf')).status).toBe(400);
	expect((await write(first, 'version:' + first)).status).toBe(200);
	expect((await write(first, 'version:' + first)).status).toBe(200);
	expect((await write(second, data)).status).toBe(200);
	expect((await write(third, data)).status).toBe(400);
	expect((await write(third, 'version:' + third)).status).toBe(400);
	expect(put).toHaveBeenCalledTimes(1);
	const token = admin.token;
	const path = '/documents/' + first + '/versions/';
	expect((await other.browser.call('GET', path + first + '/content', { token: other.token })).status).toBe(404);
	expect(
		(await admin.browser.call('POST', path + uuid() + '/commit', { token, body: { restoreFrom: first } })).status,
	).toBe(200);
	expect(
		(
			await admin.browser.call('POST', '/sync/write', {
				token,
				body: { ops: [{ op: 'DELETE', table: 'documents', id: first }] },
			})
		).status,
	).toBe(200);
	expect((await admin.browser.call('GET', '/documents/usage', { token })).body).toEqual({ used: 6, limit: 6 });
	expect((await other.browser.call('GET', '/documents/trash', { token: other.token })).body).toEqual([]);
	const recovery = '/documents/trash/' + first + '/restore';
	expect((await other.browser.call('POST', recovery, { token: other.token })).status).toBe(404);
	expect((await admin.browser.call('POST', recovery, { token })).status).toBe(200);
	expect((await admin.browser.call('GET', '/documents/trash', { token })).body).toEqual([]);
	expect((await admin.browser.call('GET', path.slice(0, -1), { token })).body).toHaveLength(2);
});

it('preserves the visible version on a retry and never acknowledges another file’s version id', async () => {
	const { tenantId, token, browser } = admin;
	await api.owner.updateTable('tenants').set({ documentQuotaBytes: '100' }).where('id', '=', tenantId).execute();
	const first = uuid(),
		second = uuid(),
		current = uuid();
	const commit = (doc: string, id: string, restoreFrom?: string) =>
		browser.call('POST', '/documents/' + doc + '/versions/' + id + '/commit', { token, body: { restoreFrom } });
	expect((await write(first, 'version:' + first)).status).toBe(200);
	expect((await write(second, 'data:text/plain;base64,YWJj')).status).toBe(200);
	vi.mocked(store.inspect).mockResolvedValueOnce({ size: 4, mimeType: 'text/plain', objectVersion: 'object-c' });
	expect((await commit(first, current)).status).toBe(200);
	expect((await commit(first, current)).status).toBe(200);
	expect((await write(first, 'version:' + first)).status).toBe(200);
	expect((await write(first, 'data:text/plain;base64,YWJj')).status).toBe(200);
	const row = await api.owner
		.selectFrom('documents')
		.select(['dataUrl', 'size'])
		.where('id', '=', first)
		.executeTakeFirstOrThrow();
	expect(row).toEqual({ dataUrl: 'version:' + current, size: 4 });
	expect((await commit(second, current, second)).status).toBe(409);
	expect((await commit(second, uuid(), first)).status).toBe(404);
	expect((await browser.call('GET', '/documents/' + second + '/versions', { token })).body).toHaveLength(1);
});
