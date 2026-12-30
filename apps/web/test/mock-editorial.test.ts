import { expect, it } from 'vitest';
import { newId } from '@clinks/domain/ids';
import { newEditorialDraft } from '@clinks/contracts/media-editorial';
import { demoMediaEditorial } from '../src/lib/demo/media/editorial.ts';
import { demoRecordStore } from '../src/lib/demo/record-store.ts';
import { setup } from './support/demo.ts';

function library() {
	const env = setup();
	env.as('besi@stille.ch', 'Stille Physio');
	return demoMediaEditorial(env.db, env.context, {
		records: demoRecordStore(env.storage, env.context.localize),
		now: Date.now,
	});
}
it('rejects subscriber flags on individual videos before saving a draft', async () => {
	const api = library();
	const index = await api.list('physio');
	const source = index.sources[0];
	const draft = { ...newEditorialDraft('Test', source.id), inSubscription: true };
	await expect(api.save('physio', 'video', source.assetId, 0, draft)).rejects.toMatchObject({ code: 'validation' });
	expect(await api.list('physio')).toEqual(index);
});
it('rolls back private source publication with the failed playlist, then publishes a repeated exercise once', async () => {
	const api = library();
	const scope = 'physio',
		kind = 'playlist',
		id = newId<string>();
	const { sources } = await api.list(scope);
	const entry = { mediaVersionId: sources[0].id, pendingTitle: 'Privat', pauseSeconds: 1, repetitions: 2 };
	const saved = await api.save(scope, kind, id, 0, {
		...newEditorialDraft('Knie'),
		inSubscription: true,
		entries: [{ ...entry }, { ...entry }],
	});
	const before = await api.list(scope);
	await expect(api.publish(scope, kind, id, saved.revision)).rejects.toMatchObject({ code: 'validation' });
	expect(await api.list(scope)).toEqual(before);
	expect(await api.get(scope, kind, id)).toEqual(saved);
	const edited = await api.save(scope, kind, id, saved.revision, { ...saved.draft, packageEligible: true });
	const released = await api.publish(scope, kind, id, edited.revision);
	const [first, second] = released.draft.entries;
	expect(first.pendingTitle).toBeUndefined();
	expect(first.mediaVersionId).toEqual(second.mediaVersionId);
	expect(first.entryId).not.toBe(second.entryId);
	expect((await api.list(scope)).published).toHaveLength(before.published.length + 2);
});
it('reports a missing editorial record as not found for reads and withdrawal checks', async () => {
	const api = library();
	const id = newId<string>();
	await expect(api.get('physio', 'video', id)).rejects.toMatchObject({ code: 'not_found' });
	await expect(api.affected('physio', 'video', id)).rejects.toMatchObject({ code: 'not_found' });
	await expect(api.publish('physio', 'video', id, 1)).rejects.toMatchObject({ code: 'not_found' });
	await expect(api.block('physio', 'video', id, 1, true)).rejects.toMatchObject({ code: 'not_found' });
});
it('loads the examples on demand without duplicating the exercise library', async () => {
	const api = library();
	await api.examples!();
	const index = await api.list('physio');
	expect(index.sources.length).toBeGreaterThanOrEqual(6);
	await api.examples!();
	expect(await api.list('physio')).toEqual(index);
});

it('does not import demo exercises into another workspace while covers are loading', async () => {
	const env = setup();
	env.as('besi@stille.ch', 'Stille Physio');
	const api = demoMediaEditorial(env.db, env.context, {
		records: demoRecordStore(env.storage, env.context.localize),
		now: Date.now,
	});
	const before = structuredClone(env.db.table('mediaEditorial'));
	const pending = api.examples!();
	env.as('besi@stille.ch', 'Stille Spitex Seeland');
	await expect(pending).rejects.toMatchObject({ code: 'unauthorized' });
	expect(env.db.table('mediaEditorial')).toEqual(before);
});
