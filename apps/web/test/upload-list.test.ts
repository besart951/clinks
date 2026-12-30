import { describe, expect, it, vi } from 'vitest';
import { UploadList } from '../src/lib/features/documents/upload-list.svelte.ts';
import { localize, setup } from './support/demo.ts';

const text = (value: string, name = 'Notiz.txt') => new File([value], name, { type: 'text/plain' });

function batch() {
	const { as, api, context } = setup();
	const session = { user: as('besi@stille.ch', 'Stille Physio'), tenantId: context.tenantId(), scopeVersion: 1 };
	const blob = vi.fn(async () => new Blob(['text']));
	const readAsDataUrl = vi.fn(
		async (file: Blob) => 'data:text/plain;charset=utf-8,' + encodeURIComponent(await file.text()),
	);
	const create = vi.spyOn(api.documents, 'create');
	const list = new UploadList({
		session,
		api,
		platform: { files: { readAsDataUrl } },
		documentFiles: { blob },
		sync: null,
		t: localize,
	});
	return { session, api, list, blob, create, readAsDataUrl };
}

describe('upload progress', () => {
	it('counts only acknowledged bytes and keeps going after a rejected file', async () => {
		const { list, create } = batch();
		await list.add([text('aa'), text('aa', 'Kopie.txt'), text('bbb'), text('b')], null, [], { used: 2, limit: 5 });
		expect(list.items.map((i) => list.state(i).stage)).toEqual(['saved', 'duplicate', 'error', 'saved']);
		expect(list.saved).toBe(2);
		expect(list.issues).toBe(2);
		expect(create).toHaveBeenCalledTimes(2);
	});
	it('a change of session while checking a duplicate stops the entire batch before any upload', async () => {
		const { list, api, session, blob, create } = batch();
		const doc = (await api.documents.list())[0];
		blob.mockImplementationOnce(async () => {
			session.scopeVersion += 2;
			return new Blob(['different']);
		});
		await list.add([text('x'.repeat(doc.size), doc.name), text('two')], doc.folderId, [doc]);
		expect(blob).toHaveBeenCalledOnce();
		expect(create).not.toHaveBeenCalled();
		expect(list.busy).toBe(false);
	});
	it('prevents a second selection from overwriting active progress', async () => {
		const { list, create } = batch();
		const first = list.add([text('one')], null, []);
		await list.add([text('two', 'Anderes.txt')], null, []);
		await first;
		expect(list.items.map((i) => i.name)).toEqual(['Notiz.txt']);
		expect(create).toHaveBeenCalledOnce();
	});
});
