import { describe, expect, it, vi } from 'vitest';
import { setup, localize } from './support/demo.ts';
import { syncedStore } from './support/synced-store.ts';
import { syncedWorkspaceTables } from '../src/lib/sync/synced-workspace-tables.ts';
import { createWorkspaceApi } from '../src/lib/data/workspace-api.ts';
import { DocumentBrowser } from '../src/lib/features/documents/document-browser.svelte.ts';
import { documentIndex } from '../src/lib/features/documents/document-catalog.ts';
import { FolderActions } from '../src/lib/features/documents/folder-actions.ts';
import { workspaceActions } from '../src/lib/state/actions.ts';

async function fixture(sqlite: boolean) {
	const env = setup();
	const user = env.as('besi@stille.ch', 'Stille Physio');
	const session = { user, tenantId: env.context.tenantId(), scopeVersion: 0 };
	const store = syncedStore(['folders', 'documents']);
	const api = sqlite ? createWorkspaceApi(syncedWorkspaceTables(store, env.context, env.db), env.context) : env.api;
	const root = await api.folders.create({ name: 'Akten', parentId: null });
	const folder = await api.folders.create({ name: '2026', parentId: root.id });
	const child = await api.folders.create({ name: 'Dezember', parentId: folder.id });
	const file = await api.documents.create({
		name: 'Text.txt',
		folderId: folder.id,
		uploadedBy: user.id,
		size: 4,
		dataUrl: 'data:text/plain,text',
		mimeType: 'text/plain',
		locked: false,
		searchText: 'Text',
		targets: [],
	});
	const data = documentIndex(await api.folders.list(), await api.documents.list(), []);
	const notify = { success: vi.fn(), error: vi.fn() };
	const browser = new DocumentBrowser(
		() => data,
		{ sort: { key: 'name', dir: 'asc' }, pinned: [folder.id], recent: [file.id] },
		() => 'Alle',
	);
	browser.open(folder.id);
	const actions = new FolderActions({ ...workspaceActions(localize, notify), session, api }, browser);
	return { env, store, api, root, folder, child, file, browser, notify, actions };
}

for (const sqlite of [false, true]) {
	describe(sqlite ? 'SQLite folders' : 'demo folders', () => {
		it('lifts the direct children in one write, keeping the parent open', async () => {
			const { api, root, folder, child, file, browser, actions } = await fixture(sqlite);
			await actions.remove(folder);
			expect(browser.folderId).toBe(root.id);
			expect(await api.folders.get(child.id)).toMatchObject({ parentId: root.id, revision: 2 });
			expect(await api.documents.get(file.id)).toMatchObject({ folderId: root.id, revision: 2 });
			await expect(api.folders.get(folder.id)).rejects.toMatchObject({ code: 'not_found' });
		});
		it('rejects a removal confirmed against an obsolete parent', async () => {
			const { api, folder, child, file, actions, notify } = await fixture(sqlite);
			await api.folders.update(folder.id, folder.revision, { parentId: null });
			await actions.remove(folder);
			expect(notify.error).toHaveBeenCalledWith(localize('error.conflict'));
			expect((await api.folders.get(child.id)).parentId).toBe(folder.id);
			expect((await api.documents.get(file.id)).folderId).toBe(folder.id);
		});
		it('leaves all children and the open folder unchanged after a write failure', async () => {
			const { env, store, api, folder, child, file, browser, actions, notify } = await fixture(sqlite);
			const before = env.db.table('audit').length;
			if (sqlite) {
				let statements = 0;
				store.onExecute(() => {
					if (++statements === 2) throw new Error('disk full');
				});
			} else env.storage.limit = 0;
			await actions.remove(folder);
			expect(notify.error).toHaveBeenCalledOnce();
			expect(browser.folderId).toBe(folder.id);
			expect((await api.folders.get(child.id)).parentId).toBe(folder.id);
			expect((await api.documents.get(file.id)).folderId).toBe(folder.id);
			expect(env.db.table('audit')).toHaveLength(before);
		});
	});
}

it('navigates branches, recent files and text searches without losing the tree', async () => {
	const { root, folder, child, file, browser } = await fixture(true);
	expect(browser.path).toEqual([root, folder]);
	expect(browser.tiles).toEqual([child]);
	expect(browser.expanded.has(root.id)).toBe(true);
	expect(browser.pinnedFolders).toEqual([folder]);
	expect(browser.moveTargets({ folder: root })).toEqual([]);
	browser.show('recent');
	expect(browser.files).toEqual([file]);
	browser.open(root.id);
	browser.search = ' text ';
	expect(browser.files).toEqual([file]);
	expect(browser.tiles).toEqual([]);
	browser.search = ' ';
	expect(browser.tiles).toEqual([folder]);
});
