import { afterAll, beforeAll, expect, it } from 'vitest';
import type { MediaScope } from '@clinks/domain/media';
import { inScope } from '@clinks/db/scope';
import { uuid } from '../../src/crypto.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
let admin: Awaited<ReturnType<Api['administrator']>>;
let other: typeof admin;
let editor: Awaited<ReturnType<Api['member']>>;
const path = (scope: MediaScope, asset: string, id: string) => `/media/${scope}/assets/${asset}/versions/${id}`;

beforeAll(async () => {
	api = await startApi();
	admin = await api.administrator('media-core@example.test', 'Medienpraxis');
	other = await api.administrator('media-other@example.test', 'Medienpraxis');
	editor = await api.member(admin, 'media-editor@example.test', ['physio.media.edit']);
});
afterAll(async () => {
	await api?.stop();
});

it('scopes versions to the current workspace, product and asset while keeping source references private', async () => {
	const ids = [];
	for (const scope of ['physio', 'spitex'] as const) {
		const tenantId = admin.tenantId;
		const lib = await api.owner
			.selectFrom('mediaLibraries')
			.select('id')
			.where('tenantId', '=', tenantId)
			.where('scope', '=', scope)
			.executeTakeFirstOrThrow();
		const assetId = uuid(),
			id = uuid();
		await api.owner.insertInto('mediaAssets').values({ id: assetId, tenantId, scope, libraryId: lib.id }).execute();
		await api.owner
			.insertInto('mediaVersions')
			.values({ id, assetId, tenantId, scope, title: 'Einführung', language: 'de-CH', durationSeconds: 15 })
			.execute();
		await api.owner
			.insertInto('auth.mediaSources')
			.values({ id, tenantId, scope, provider: 'local', providerRef: id })
			.execute();
		ids.push({ scope, assetId, id });
		const request = (token: string, area: MediaScope = scope, asset = assetId) =>
			api.client().call('GET', path(area, asset, id), { token });
		const preview = await request(admin.token);
		expect(preview.status).toBe(200);
		expect(preview.body).toEqual({ scope, assetId, id, title: 'Einführung', language: 'de-CH', durationSeconds: 15 });
		expect((await request(editor.token)).status).toBe(scope === 'physio' ? 200 : 403);
		expect((await request(other.token)).status).toBe(404);
		expect((await request(admin.token, scope, uuid())).status).toBe(404);
		expect((await request(admin.token, scope === 'physio' ? 'spitex' : 'physio')).status).toBe(404);
	}
	const editorId = await api.owner
		.selectFrom('users')
		.select('id')
		.where('email', '=', 'media-editor@example.test')
		.executeTakeFirstOrThrow();
	await inScope(api.db, { userId: editorId.id, tenantId: admin.tenantId }, async (tx) => {
		expect(await tx.selectFrom('mediaVersions').select('scope').execute()).toEqual([{ scope: 'physio' }]);
		expect(await tx.selectFrom('auth.mediaSources').select('providerRef').execute()).toEqual([]);
	});
	const physio = ids[0]!;
	await api.owner
		.updateTable('tenants')
		.set({ enabledModules: ['spitex'] })
		.where('id', '=', admin.tenantId)
		.execute();
	expect(
		(await api.client().call('GET', path('physio', physio.assetId, physio.id), { token: admin.token })).status,
	).toBe(403);
});
