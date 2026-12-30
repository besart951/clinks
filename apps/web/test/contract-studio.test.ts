import { describe, expect, it, vi } from 'vitest';
import { contractTextDocument } from '@clinks/domain/contracts';
import { newId } from '@clinks/domain/ids';
import { Studio } from '../src/lib/features/contracts/studio.svelte.ts';
import { demoTemplates } from '../src/lib/demo/contracts/templates.ts';
import { ApiError } from '../src/lib/data/api-error.ts';
import { setup, localize } from './support/demo.ts';

function fixture() {
	const { as, db, context, contracts } = setup();
	const user = as('besi@stille.ch', 'Stille Physio');
	const tenant = db.table('tenants').find((row) => row.id === context.tenantId())!;
	const repo = demoTemplates(contracts, () => undefined);
	const session = { user, tenant, displayName: 'Editor', tenantId: tenant.id, scopeVersion: 1 };
	const workspace = {
		session,
		contractTemplatesRepo: repo,
		t: localize,
		message: (e: unknown) => (e instanceof Error ? e.message : 'unknown'),
		i18n: { date: () => '' },
	};
	const studio = new Studio(workspace, 'general');
	studio.meta.title = 'Title';
	studio.version.documentJson = contractTextDocument('Original');
	return { repo, studio, session, workspace };
}

describe('contract studio publication', () => {
	it('marks the submitted title as saved while retaining input made during publication', async () => {
		const { repo, studio } = fixture();
		const create = repo.create;
		vi.spyOn(repo, 'create').mockImplementationOnce(async (input) => {
			studio.meta.title = 'Later';
			return create(input);
		});
		expect(await studio.save()).toBe(true);
		expect(studio.dirty).toBe(true);
		expect((await repo.list())[0].title).toBe('Title');
		expect(await studio.save()).toBe(true);
		expect(studio.dirty).toBe(false);
		expect(await repo.list()).toMatchObject([{ title: 'Later', currentVersionNumber: 2 }]);
	});

	it('retries the identical payload after a lost version response and releases the editor afterwards', async () => {
		const { repo, studio } = fixture();
		const publish = repo.version;
		const version = vi.spyOn(repo, 'version').mockImplementationOnce(async (...args) => {
			await publish(...args);
			throw new Error('response lost');
		});
		expect(await studio.save()).toBe(false);
		expect(studio.uncertain).toBe(true);
		studio.version.documentJson = contractTextDocument('Changed after submit');
		expect(await studio.save()).toBe(true);
		expect(studio.uncertain).toBe(false);
		expect(studio.dirty).toBe(true);
		expect(version.mock.calls[1]).toEqual(version.mock.calls[0]);
		expect(await repo.list()).toMatchObject([{ currentVersionNumber: 1 }]);
		expect(await studio.save()).toBe(true);
		expect(studio.dirty).toBe(false);
	});

	it('leaves an editor usable after retry returns a definitive rejection', async () => {
		const { repo, studio } = fixture();
		vi.spyOn(repo, 'version')
			.mockRejectedValueOnce(new Error('no response'))
			.mockRejectedValueOnce(new ApiError('validation', 'invalid'));
		await studio.save();
		expect(studio.uncertain).toBe(true);
		await studio.save();
		expect(studio.uncertain).toBe(false);
		expect(studio.error).toBe('invalid');
		expect(await studio.save()).toBe(true);
		expect(await repo.list()).toHaveLength(1);
	});

	it('does not publish after leaving the tenant during creation', async () => {
		const { repo, studio, session } = fixture();
		const create = repo.create;
		vi.spyOn(repo, 'create').mockImplementationOnce(async (input) => {
			const saved = await create(input);
			session.scopeVersion++;
			return saved;
		});
		const publish = vi.spyOn(repo, 'version');
		await studio.save();
		expect(publish).not.toHaveBeenCalled();
		expect(studio.dirty).toBe(true);
	});

	it('disallows a publication based on a superseded version and permits an exact replay', async () => {
		const { repo, studio } = fixture();
		await studio.save();
		const [current] = await repo.list();
		const first = { ...studio.version, expectedRevision: current.revision, requestId: newId<string>() };
		const version = await repo.version(current.id, first);
		await expect(repo.version(current.id, first)).resolves.toEqual(version);
		await expect(repo.version(current.id, { ...first, requestId: newId<string>() })).rejects.toMatchObject({
			code: 'conflict',
		});
		studio.version.documentJson = contractTextDocument('Later edit');
		await studio.save();
		expect(studio.dirty).toBe(true);
		expect(await repo.list()).toMatchObject([{ currentVersionNumber: 2 }]);
	});
});
