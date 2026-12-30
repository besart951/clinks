import { memoryFiles } from './support/files.ts';
import { OfflineDocuments } from '../src/lib/data/documents/offline.ts';
import { uploadDocument } from '../src/lib/features/documents/upload.ts';
import { describe, expect, it, vi } from 'vitest';
import { newId } from '@clinks/domain/ids';
import { remoteDocuments } from '../src/lib/data/documents/storage.ts';
import { demoDocuments } from '../src/lib/demo/documents/storage.ts';
import { setup, localize } from './support/demo.ts';

function practice() {
	const env = setup();
	env.as('besi@stille.ch', 'Stille Physio');
	const tenantId = env.context.tenantId()!;
	const doc = env.db.table('documents').find((row) => row.tenantId === tenantId && row.targets.length > 0)!;
	return { ...env, doc, tenantId };
}

describe('removed demo documents', () => {
	it('checks the active tenant on every read, restore and discard', async () => {
		const { doc, context, tenantId, as } = practice();
		const storage = demoDocuments(context);
		storage.localTrash!.remember(doc);
		as('besi@stille.ch', 'Stille Spitex Seeland');
		expect(await storage.trash(tenantId)).toEqual([]);
		expect(await storage.trash(context.tenantId()!)).toEqual([]);
		const restore = vi.fn();
		await expect(storage.recover(doc.id, restore)).rejects.toMatchObject({ code: 'not_found' });
		storage.localTrash!.forget(doc.id);
		expect(restore).not.toHaveBeenCalled();
		as('besi@stille.ch', 'Stille Physio');
		expect(await storage.trash(tenantId)).toEqual([{ id: doc.id, name: doc.name }]);
	});

	it('retains the file on access loss or a failed write and clears old links on success', async () => {
		const { doc, context, tenantId } = practice();
		let allowed = false;
		const storage = demoDocuments({ ...context, can: () => allowed });
		storage.localTrash!.remember(doc);
		const restore = vi.fn().mockRejectedValueOnce(new Error('full')).mockResolvedValueOnce(undefined);
		expect(await storage.trash(tenantId)).toEqual([]);
		await expect(storage.recover(doc.id, restore)).rejects.toMatchObject({ code: 'forbidden' });
		expect(restore).not.toHaveBeenCalled();
		allowed = true;
		await expect(storage.recover(doc.id, restore)).rejects.toThrow('full');
		expect(await storage.trash(tenantId)).toHaveLength(1);
		await storage.recover(doc.id, restore);
		expect(restore).toHaveBeenLastCalledWith({ ...doc, targets: [] });
		expect(doc.targets).toHaveLength(1);
		expect(await storage.trash(tenantId)).toEqual([]);
	});

	it('keeps public downloads bound to the originating tenant and emits once per change', async () => {
		const { db, doc, tenantId, documentShares: shares, as } = practice();

		const id = newId();
		const token = 'demo-link';
		db.table('documentShares').push({
			id,
			tenantId,
			documentId: doc.id,
			token,
			expiresAt: new Date(Date.now() + 86400000).toISOString(),
			revokedAt: null,
			openCount: 0,
			createdAt: new Date().toISOString(),
		});
		const change = vi.fn();
		db.on(change);
		const saved = doc.tenantId;
		as('besi@stille.ch', 'Stille Spitex Seeland');
		doc.tenantId = db.table('tenants').find((row) => row.id !== tenantId)!.id;
		await expect(shares.open(token)).rejects.toMatchObject({ code: 'not_found' });
		db.table('documents').find((row) => row.id === doc.id)!.tenantId = saved;
		await expect(shares.revoke(id)).rejects.toMatchObject({ code: 'not_found' });
		expect(change).not.toHaveBeenCalled();
		expect((await shares.open(token)).url).toBe(doc.dataUrl);
		expect(change).toHaveBeenCalledTimes(1);
		as('besi@stille.ch', 'Stille Physio');
		expect((await shares.list(doc.id))[0].openCount).toBe(1);
		await shares.revoke(id);
		await expect(shares.open(token)).rejects.toMatchObject({ code: 'not_found' });
		expect(change).toHaveBeenCalledTimes(2);
	});
});

describe('remote version content', () => {
	it('tries the selected version directly and uses the authenticated relay only if needed', async () => {
		const { doc } = practice();
		const id = newId();
		const paths: string[] = [];
		let url = 'data:text/plain,direct';
		const files = remoteDocuments(
			{
				async request<T>(method: string, path: string) {
					paths.push(method + ' ' + path);
					return { url } as T;
				},
				async download(path) {
					paths.push('GET ' + path);
					return new Blob(['relay']);
				},
			},
			localize,
		);
		const version = { ...doc, dataUrl: 'version:' + id };
		const read = async () => new TextDecoder().decode(await files.history!.read(version));
		expect(await read()).toBe('direct');
		const base = 'GET /documents/' + doc.id + '/versions/' + id;
		expect(paths).toEqual([base + '/download']);
		url = 'data:text/plain,%zz';
		expect(await read()).toBe('relay');
		expect(paths.slice(1)).toEqual([base + '/download', base + '/content']);
	});
});

it.each(['user', 'tenant', 'session'])('does not upload a file read under the previous %s', async (change) => {
	const { as, context, db } = practice();
	const tenantId = context.tenantId()!;
	const user = as('besi@stille.ch', 'Stille Physio');
	const session = { user, tenantId, scopeVersion: 1 };
	const create = vi.fn();
	const files = {
		async readAsDataUrl() {
			if (change === 'session') session.scopeVersion++;
			else if (change === 'user') session.user = db.table('users').find((row) => row.id !== user.id)!;
			else session.tenantId = db.table('tenants').find((row) => row.id !== tenantId)!.id;
			return 'data:text/plain,text';
		},
	};
	const file = new File(['text'], 'test.txt', { type: 'text/plain' });
	await expect(
		uploadDocument({ api: { documents: { create } }, session, t: localize, platform: { files } }, file, {}),
	).rejects.toMatchObject({ code: 'unauthorized' });
	expect(create).not.toHaveBeenCalled();
});

function offlineDevice() {
	const { blobs, storage } = memoryFiles();
	const versions = new OfflineDocuments(storage);
	const { doc } = practice();
	const old = { ...doc, dataUrl: 'version:one' };
	const next = { ...doc, dataUrl: 'version:two' };
	return { versions, blobs, storage, old, next };
}

describe('offline versions', () => {
	it('does not let an older response evict a newer version', async () => {
		const { versions, blobs, old, next } = offlineDevice();
		const pending = Promise.withResolvers<Blob>();
		const started = Promise.withResolvers<void>();
		const slow = versions.refresh(
			[old],
			() => {
				started.resolve();
				return pending.promise;
			},
			() => true,
		);
		await started.promise;
		await versions.refresh(
			[next],
			async () => new Blob(['next']),
			() => true,
		);
		pending.resolve(new Blob(['older']));
		await slow;
		expect(await versions.read(old)).toBeNull();
		expect(await (await versions.read(next))!.text()).toBe('next');
		expect(blobs.size).toBe(1);
	});
	it('forgets a download on sign-out without waiting for the network', async () => {
		const { versions, blobs, old } = offlineDevice();
		const pending = Promise.withResolvers<Blob>();
		const started = Promise.withResolvers<void>();
		const downloading = versions.refresh(
			[old],
			() => {
				started.resolve();
				return pending.promise;
			},
			() => true,
		);
		await started.promise;
		await versions.clear();
		pending.resolve(new Blob(['ignored']));
		await downloading;
		expect(blobs.size).toBe(0);
	});
	it('clears after an in-flight write and accepts files again after signing in', async () => {
		const { versions, storage, blobs, old, next } = offlineDevice();
		const pending = Promise.withResolvers<void>();
		const started = Promise.withResolvers<void>();
		const put = storage.put;
		storage.put = async (key, blob) => {
			started.resolve();
			await pending.promise;
			await put(key, blob);
		};
		const downloading = versions.refresh(
			[old],
			async () => new Blob(['old']),
			() => true,
		);
		await started.promise;
		const cleared = versions.clear();
		pending.resolve();
		await Promise.all([downloading, cleared]);
		expect(blobs.size).toBe(0);
		await versions.refresh(
			[next],
			async () => new Blob(['next']),
			() => true,
		);
		expect(blobs.size).toBe(1);
	});
	it('ignores stale requests and skips retained or inline bytes', async () => {
		const { versions, old, blobs } = offlineDevice();
		const download = vi.fn(async () => new Blob(['new']));
		await versions.refresh([old], download, () => true);
		await versions.refresh([], download, () => false);
		expect(blobs.size).toBe(1);
		await versions.refresh([old, { ...old, dataUrl: 'data:text/plain,abc' }], download, () => true);
		expect(download).toHaveBeenCalledOnce();
		await versions.refresh([], download, () => true);
		expect(blobs.size).toBe(0);
	});
});
