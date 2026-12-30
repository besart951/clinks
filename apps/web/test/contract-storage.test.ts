import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { newId } from '@clinks/domain/ids';
import type { VersionCreate } from '../src/lib/data/contracts/repositories.ts';
import { publicDemoStore } from '../src/lib/demo/contracts/public.ts';
import { baseFromDemo } from '../src/lib/demo/contracts/template-pdfs.ts';
import { demoTemplates } from '../src/lib/demo/contracts/templates.ts';
import { localize, setup } from './support/demo.ts';

async function pdfSetup() {
	const { as, contracts, contractFiles, storage } = setup();
	as('besi@stille.ch', 'Stille Physio');
	const templates = demoTemplates(contracts, () => undefined);
	const { id } = await templates.create({
		requestId: newId(),
		scope: 'general',
		kind: 'pdf_overlay',
		title: 'Auftrag',
		description: '',
		locale: 'de-CH',
		signingOrder: 'parallel',
		requireOtp: false,
		defaultExpiryHours: 72,
		allowRecipientDecline: true,
	});
	const pdf = new Blob([new Uint8Array(await readFile(new URL('./e2e/fixtures/practice-base.pdf', import.meta.url)))], {
		type: 'application/pdf',
	});
	const request: VersionCreate = {
		requestId: newId(),
		documentJson: null,
		signerRoles: [{ key: 'client', label: 'Klient', kind: 'external', required: true, order: 1 }],
		fields: [
			{
				id: 'sign',
				type: 'signature',
				roleKey: 'client',
				label: 'Unterschrift',
				required: true,
				overlay: { pageIndex: 0, xPct: 12, yPct: 40, widthPct: 48, heightPct: 16 },
			},
		],
	};

	return { templates, id, contracts, contractFiles, storage, as, pdf, request };
}

it('shares one cleaned base PDF across demo signers without leaking retries, failed saves or unrelated stores', async () => {
	const { templates, id, contractFiles, storage, pdf, request } = await pdfSetup();
	const version = await templates.version(id, request, pdf);
	expect((await templates.version(id, request, pdf)).id).toBe(version.id);
	const signedIn = await templates.basePdf(id, version.id);
	const signer = publicDemoStore({ storage, files: contractFiles.storage }, localize);
	expect(await baseFromDemo(signer, version.id)).toBe(signedIn);
	expect(signedIn.type).toBe('application/pdf');
	await expect(baseFromDemo(setup().contracts, version.id)).rejects.toMatchObject({ code: 'not_found' });
	storage.limit = 0;
	await expect(templates.version(id, { ...request, requestId: newId() }, pdf)).rejects.toThrow('QuotaExceededError');
	expect([...contractFiles.blobs.values()]).toEqual([signedIn]);
});

it('preserves unedited contract settings and revisions on title-only changes and archival', async () => {
	const { as, contracts } = setup();
	as('besi@stille.ch', 'Stille Physio');
	const templates = demoTemplates(contracts, () => undefined);
	const create = {
		requestId: newId<string>(),
		scope: 'physio',
		kind: 'editor',
		title: 'Auftrag',
		description: 'Details',
		locale: 'en-US',
		signingOrder: 'sequential',
		requireOtp: true,
		defaultExpiryHours: 42,
		allowRecipientDecline: false,
	} as const;
	const original = await templates.create(create);
	const { id, revision } = original;
	const patch = { title: 'Umbenannt', revision };
	const updated = await templates.patch(id, patch);
	expect(updated).toEqual({ ...original, title: patch.title, revision: revision + 1 });
	expect(await templates.patch(id, patch)).toEqual(updated);
	await templates.archive(id);
	await templates.archive(id);
	expect(await templates.get(id)).toMatchObject({ ...updated, revision: updated.revision + 1, archived: true });
	await expect(templates.patch(id, { revision: updated.revision, archived: false })).rejects.toMatchObject({
		code: 'conflict',
	});
	await expect(templates.create(create)).rejects.toMatchObject({ code: 'conflict' });
});

it('drops a pending base after a tenant switch and keeps the original revision', async () => {
	const { templates, id, contractFiles, as, request, pdf } = await pdfSetup();
	const save = contractFiles.storage.put;
	contractFiles.storage.put = async (key, blob) => {
		await save(key, blob);
		as('besi@stille.ch', 'Stille Spitex Seeland');
	};
	await expect(templates.version(id, request, pdf)).rejects.toMatchObject({ code: 'forbidden' });
	as('besi@stille.ch', 'Stille Physio');
	expect(await templates.get(id)).toMatchObject({ revision: 1, version: null });
	expect(contractFiles.blobs.size).toBe(0);
});

it('binds a publication request to its template, accepts reordered attributes and rejects unknown fields', async () => {
	const { as, contracts } = setup();
	as('besi@stille.ch', 'Stille Physio');
	const templates = demoTemplates(contracts, () => undefined);
	const selection = { locale: 'de-CH', keys: ['physio-appointments', 'physio-treatment-v2'] } as const;
	expect(await templates.seed({ ...selection, keys: [...selection.keys] })).toEqual({ created: 2 });
	expect(await templates.seed({ ...selection, keys: [...selection.keys] })).toEqual({ created: 0 });
	const [one, two] = await templates.list('physio');
	const version = (await templates.get(one!.id)).version!;
	const request: VersionCreate = {
		requestId: newId(),
		documentJson: {
			type: 'doc',
			content: [{ type: 'contractField', attrs: { id: version.fields[0]!.id, label: 'Name' } }],
		},
		fields: version.fields,
		signerRoles: version.signerRoles,
	};
	const first = await templates.version(one!.id, request);
	await expect(templates.version(two!.id, request)).rejects.toMatchObject({ code: 'conflict' });
	const changedOrder: VersionCreate = {
		...request,
		documentJson: {
			type: 'doc',
			content: [{ type: 'contractField', attrs: { label: 'Name', id: version.fields[0]!.id } }],
		},
	};
	expect(await templates.version(one!.id, changedOrder)).toEqual(first);
	await expect(
		templates.version(one!.id, {
			...request,
			requestId: newId(),
			documentJson: {
				type: 'doc',
				content: [{ type: 'paragraph', content: [{ type: 'contractField', attrs: { id: 'missing' } }] }],
			},
		}),
	).rejects.toMatchObject({ code: 'validation' });
	await templates.archive(one!.id);
	await expect(templates.version(one!.id, request)).rejects.toMatchObject({ code: 'conflict' });
	expect(await templates.seed({ ...selection, keys: [...selection.keys] })).toEqual({ created: 0 });
	expect((await templates.get(one!.id)).revision).toEqual(3);
	expect((await templates.get(two!.id)).revision).toEqual(1);
});
