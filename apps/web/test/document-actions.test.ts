import { describe, expect, it, vi } from 'vitest';
import { DocumentActions } from '../src/lib/features/documents/document-actions.ts';
import { DocumentPreferences } from '../src/lib/features/documents/document-preferences.svelte.ts';
import { clearDocumentPreferences } from '../src/lib/features/documents/preferences.ts';
import { StoragePreferences } from '../src/lib/platform/web-storage.ts';
import { workspaceActions, type Notifications } from '../src/lib/state/actions.ts';
import { setup, localize } from './support/demo.ts';

function practice() {
	const env = setup();
	env.as('besi@stille.ch', 'Stille Physio');
	const tenant = env.context.tenantId()!;
	const doc = env.db.table('documents').find((row) => row.tenantId === tenant && !row.locked)!;
	const folder = env.db.table('folders').find((row) => row.tenantId === tenant && row.id !== doc.folderId)!;
	const notify = { success: vi.fn<Notifications['success']>(), error: vi.fn() };
	const documentFiles = { rememberRemoved: vi.fn(), forgetRemoved: vi.fn() };
	const session = {
		get user() {
			return { id: env.context.actorId()! };
		},
		get tenantId() {
			return env.context.tenantId();
		},
		scopeVersion: 1,
	};
	const ports = {
		...workspaceActions(localize, notify, () => session.scopeVersion),
		api: env.api,
		documentFiles,
		session,
	};
	const actions = new DocumentActions(ports);
	const undo = () => notify.success.mock.calls.at(-1)![1]!.action!.onClick();
	return { ...env, tenant, doc, folder, actions, undo, notify, documentFiles, session, ports };
}
describe('document choices and commands', () => {
	it('retains a layout across tenants and only writes personal files for the active view', () => {
		const { storage, tenant, as, context, doc, folder } = practice();
		const prefs = new StoragePreferences(storage);
		const original = new DocumentPreferences(prefs, tenant, () => context.tenantId() === tenant);
		original.togglePin(folder);
		original.setView('cards');
		original.toggleOffline(folder);
		original.opened(doc);
		const reopened = new DocumentPreferences(prefs, tenant, () => true);
		expect(reopened.isOffline(folder)).toBe(true);
		expect(reopened.isPinned(folder)).toBe(true);
		expect(reopened.recent).toEqual([doc.id]);
		as('besi@stille.ch', 'Stille Spitex Seeland');
		clearDocumentPreferences(prefs, [tenant]);
		original.opened(doc);
		original.togglePin(folder);
		for (const id of [tenant, context.tenantId()]) {
			const next = new DocumentPreferences(prefs, id, () => true);
			expect(next.view).toBe('cards');
			expect(next.recent).toEqual([]);
			expect(next.offline).toEqual([]);
			expect(next.pinned).toEqual([]);
		}
	});
	it('undoes a move on the latest version and keeps a subsequent name change', async () => {
		const { doc, folder, actions, api, undo, notify } = practice();
		const before = structuredClone(doc);
		await actions.moveAll([before], folder.id);
		const moved = await api.documents.get(doc.id);
		expect(moved.folderId).toBe(folder.id);
		await api.documents.update(doc.id, moved.revision, { name: 'neu.pdf' });
		await undo();
		expect(await api.documents.get(doc.id)).toMatchObject({ folderId: before.folderId, name: 'neu.pdf' });
		expect(notify.error).not.toHaveBeenCalled();
	});
	it('retains locked files and removes the local trash entry only after restoration', async () => {
		const { doc, actions, api, documentFiles, undo, notify } = practice();
		await actions.remove([{ ...doc, locked: true }]);
		expect(documentFiles.rememberRemoved).not.toHaveBeenCalled();
		expect(notify.success).not.toHaveBeenCalled();
		await actions.remove([doc]);
		expect(documentFiles.rememberRemoved).toHaveBeenCalledWith(doc);
		expect(documentFiles.forgetRemoved).not.toHaveBeenCalled();
		await expect(api.documents.get(doc.id)).rejects.toMatchObject({ code: 'not_found' });
		await undo();
		expect((await api.documents.get(doc.id)).name).toBe(doc.name);
		expect(documentFiles.forgetRemoved).toHaveBeenCalledWith(doc.id);
		expect(notify.error).not.toHaveBeenCalled();
	});

	it('rejects the entire undo before moving any file if another person has since moved one', async () => {
		const { doc, folder, actions, api, db, tenant, undo, notify } = practice();
		const second = db
			.table('documents')
			.find((row) => row.tenantId === tenant && row.id !== doc.id && row.folderId === null && !row.locked)!;
		await actions.moveAll([doc, second], folder.id);
		const current = await api.documents.get(second.id);
		await api.documents.update(second.id, current.revision, { folderId: doc.folderId });
		await undo();
		expect((await api.documents.get(doc.id)).folderId).toBe(folder.id);
		expect((await api.documents.get(second.id)).folderId).toBe(doc.folderId);
		expect(notify.error).toHaveBeenCalledWith(localize('error.conflict'));
	});
	it('stops a group move after leaving and reopening the tenant', async () => {
		const { doc, folder, actions, api, db, tenant, session, notify } = practice();
		const second = db
			.table('documents')
			.find((row) => row.tenantId === tenant && row.id !== doc.id && row.folderId === null && !row.locked)!;
		const update = api.documents.update.bind(api.documents);
		const write = vi.spyOn(api.documents, 'update').mockImplementationOnce(async (...args) => {
			const saved = await update(...args);
			session.scopeVersion++;
			return saved;
		});
		await actions.moveAll([doc, second], folder.id);
		expect(write).toHaveBeenCalledTimes(1);
		expect((await api.documents.get(second.id)).folderId).toBeNull();
		expect(notify.success).not.toHaveBeenCalled();
	});
	it('never puts a deleted file into another session’s trash', async () => {
		const { doc, api, actions, session, documentFiles } = practice();
		const remove = api.documents.remove.bind(api.documents);
		vi.spyOn(api.documents, 'remove').mockImplementationOnce(async (...args) => {
			const result = await remove(...args);
			session.scopeVersion++;
			return result;
		});
		await actions.remove([doc]);
		expect(documentFiles.rememberRemoved).not.toHaveBeenCalled();
	});
});

it('enforces the same folder and file destinations in the demo repository', async () => {
	const { api, folder, doc, as } = practice();
	const child = await api.folders.create({ name: 'Unterordner', parentId: folder.id });
	await expect(api.folders.update(folder.id, folder.revision, { parentId: child.id })).rejects.toMatchObject({
		code: 'conflict',
	});
	as('besi@stille.ch', 'Stille Spitex Seeland');
	const other = await api.folders.create({ name: 'Praxis B', parentId: null });
	as('besi@stille.ch', 'Stille Physio');
	await expect(api.folders.create({ name: 'Falsch', parentId: other.id })).rejects.toMatchObject({ code: 'conflict' });
	await expect(api.documents.update(doc.id, doc.revision, { folderId: other.id })).rejects.toMatchObject({
		code: 'conflict',
	});
});
