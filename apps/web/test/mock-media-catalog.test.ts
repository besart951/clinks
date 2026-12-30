import { expect, it } from 'vitest';
import { emptyLibrarySettings } from '@clinks/contracts/media-settings';
import { newId } from '@clinks/domain/ids';
import { demoRecordStore } from '../src/lib/demo/record-store.ts';
import { demoCatalog } from '../src/lib/demo/media/catalog.ts';
import { projectDemoCatalog } from '../src/lib/demo/media/catalog-projection.ts';
import { publicDemoView } from '../src/lib/demo/media/catalog-store.ts';
import { demoMediaEditorial } from '../src/lib/demo/media/editorial.ts';
import { fixture } from '../src/lib/demo/media/examples.ts';
import { StoragePreferences } from '../src/lib/platform/web-storage.ts';
import { setup } from './support/demo.ts';

async function publishedCatalog() {
	const { db, as, context, storage } = setup();
	as('besi@stille.ch', 'Stille Physio');
	const records = demoRecordStore(storage, context.localize);
	const api = demoMediaEditorial(db, context, { records, now: Date.now });
	await api.examples!();
	const library = db.table('mediaEditorial')[0];
	const { tenantId, scope } = library;
	const prefs = new StoragePreferences(storage);
	const category = newId<string>();
	const hidden = newId<string>();
	const settings = {
		...emptyLibrarySettings(),
		publicCatalog: true,
		categories: [
			{ id: category, name: 'Balance', archived: false, filterable: true },
			{ id: hidden, name: 'Intern', archived: true, filterable: true },
		],
	};
	db.table('mediaSettings').push({ id: newId(), tenantId, scope, settings });
	const video = library.published.find((v) => v.id === fixture(8))!;
	video.draft.categories = [category, hidden];
	video.draft.translations = { fr: { title: 'Lever', instructions: 'Lentement', fields: { trainingTopic: 'Privé' } } };
	const playlist = library.published.find((v) => v.kind === 'playlist' && v.draft.freePlayback)!;
	const entryId = newId<string>();
	Object.assign(playlist.draft.entries[1], {
		entryId,
		texts: { de: { title: 'Beugen', instructions: 'Sitzend' } },
		regions: 'Vertraulich',
	});
	const paid = library.published.find((v) => v.kind === 'playlist' && v.draft.publicListing && !v.draft.freePlayback)!;
	paid.draft.instructions = 'Bezahlt';
	paid.draft.trailerVersionId = video.id;
	const publish = () => projectDemoCatalog(db, records);
	const view = () => publicDemoView(prefs, tenantId, scope);
	const catalog = demoCatalog(prefs, tenantId, scope);
	publish();
	return { catalog, view, publish, storage, library, category, video, playlist, entryId, paid };
}
it('keeps category filters, staff metadata and protected copy out of viewer details', async () => {
	const { catalog, view, category, video, paid, entryId, playlist } = await publishedCatalog();
	const page = await catalog.list({ page: 1, q: 'LEVER', category });
	expect(page.categories).toEqual([{ id: category, name: 'Balance' }]);
	expect(page.items.map((v) => v.id)).toEqual([video.id]);
	expect(page.items[0].translations?.fr).toEqual({ title: 'Lever', instructions: '' });
	expect(JSON.stringify(view())).not.toMatch(/Privé|Vertraulich|Bezahlt|Intern/u);
	const detail = await catalog.detail('playlist', paid.id);
	expect(detail).toMatchObject({
		clips: [],
		restrictedEntries: 0,
		instructions: '',
		trailer: { versionId: video.id, example: 2 },
	});
	expect(detail).not.toHaveProperty('categories');
	const free = await catalog.detail('playlist', playlist.id);
	expect(free.clips[1]).toMatchObject({
		entryId,
		title: 'Beugen',
		instructions: 'Sitzend',
		example: 2,
		translations: { fr: { instructions: 'Lentement' } },
	});
});
it.each(['blocked', 'replaced'])(
	'drops a %s video and its trailer but preserves timing and the other exercises',
	async (reason) => {
		const { catalog, library, video, paid, playlist, publish } = await publishedCatalog();
		const row = library.records.find((r) => r.id === video.ownerId)!;
		if (reason === 'blocked') row.blocked = true;
		else row.currentVersionId = newId();
		publish();
		await expect(catalog.detail('video', video.id)).rejects.toThrow();
		expect((await catalog.detail('playlist', paid.id)).trailer).toBeNull();
		const free = await catalog.detail('playlist', playlist.id);
		expect(free).toMatchObject({ durationSeconds: 16, restrictedEntries: 1, clips: [{ example: 4 }] });
		expect(JSON.stringify(free)).not.toContain(video.id);
	},
);
it('withdraws the previous public copy when a refreshed publication exceeds storage capacity', async () => {
	const { catalog, storage, view, video, library, publish } = await publishedCatalog();
	expect(view()).toBeDefined();
	library.records.find((r) => r.id === video.ownerId)!.blocked = true;
	storage.limit = 1;
	publish();
	expect(!!view()).toBe(false);
	await expect(catalog.detail('video', video.id)).rejects.toThrow();
});
