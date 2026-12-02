import { afterAll, beforeAll, it, expect } from 'vitest';
import { inScope } from '@clinks/db/scope';
import { emptyLibrarySettings } from '@clinks/contracts/media-settings';
import { uuid } from '../../src/crypto.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
let admin: Awaited<ReturnType<Api['administrator']>>;
let other: typeof admin;
beforeAll(async () => {
	api = await startApi();
	admin = await api.administrator('libadmin@example.test', 'Praxis');
	other = await api.administrator('libother@example.test', 'Praxis');
});
afterAll(async () => {
	await api?.stop();
});
it('serializes settings revisions, preserves archived categories and isolates practices and products', async () => {
	const get = (area: string, token = admin.token) =>
		api.client().call('GET', '/media/' + area + '/settings', { token });
	const put = (area: string, body: object, token = admin.token) =>
		api.client().call('PUT', '/media/' + area + '/settings', { token, body });
	const editor = await api.member(admin, 'library-editor@example.test', ['physio.media.edit']);
	const initial = emptyLibrarySettings();
	expect((await get('physio')).body).toEqual(initial);
	expect((await get('physio', editor.token)).status).toBe(403);
	const id = uuid();
	const update = {
		...initial,
		publicCatalog: true,
		sales: true,
		categories: [{ id, name: 'Testgruppe', filterable: true, archived: false }],
	};
	const simultaneous = await Promise.all([put('physio', update), put('physio', update)]);
	expect(simultaneous.map((r) => r.status).sort()).toEqual([200, 409]);
	const saved = (await get('physio')).body;
	expect(saved).toEqual({ ...update, revision: 1 });
	expect((await get('spitex')).body).toEqual(initial);
	expect((await get('physio', other.token)).body).toEqual(initial);
	expect((await put('physio', { ...saved, categories: [] })).status).toBe(400);
	expect((await put('physio', { ...saved, defaultDays: 999, maxDays: 30 })).status).toBe(400);
	expect((await put('spitex', update)).status).toBe(409);
	expect((await get('spitex')).body).toEqual(initial);
	const archived = { ...saved, categories: [{ ...update.categories[0], archived: true, name: 'Archiv' }] };
	expect((await put('physio', archived)).body).toEqual({ ...archived, revision: 2 });
	expect((await put('physio', saved, editor.token)).status).toBe(403);
	const uid = await api.owner
		.selectFrom('users')
		.select('id')
		.where('email', '=', 'library-editor@example.test')
		.executeTakeFirstOrThrow();
	await inScope(api.db, { tenantId: admin.tenantId, userId: uid.id }, async (tx) => {
		const r = await tx
			.updateTable('mediaCategories')
			.set({ name: 'Unzulässig' })
			.where('id', '=', id)
			.executeTakeFirst();
		expect(r.numUpdatedRows).toBe(0n);
	});
	const changes = await api.owner
		.selectFrom('audit')
		.select('target')
		.where('action', '=', 'media.settings.updated')
		.where('tenantId', '=', admin.tenantId)
		.execute();
	expect(changes).toHaveLength(2);
});
