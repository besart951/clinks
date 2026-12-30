import { DocumentFiles } from '../src/lib/data/documents/files.ts';
import { InvoiceFiles } from '../src/lib/data/finance/invoice-files.ts';
import { expect, it, vi } from 'vitest';
import { PrivacyModel } from '../src/lib/features/settings/privacy.svelte.ts';
import { reportSource } from './support/report.ts';

function exportWorkspace() {
	const { source, env } = reportSource();
	const save = vi.fn();
	const notify = { success: vi.fn(), error: vi.fn() };
	const model = new PrivacyModel({
		...source,
		account: env.account,
		api: env.api,
		bankImports: env.bankImports,
		session: Object.assign(source.session, { signOut: vi.fn() }),
		platform: { files: { save } },
		notify,
		message: () => 'failed',
		fieldErrors: () => ({}),
	});
	return { model, env, save, notify, source };
}

it('stops before joining account data from one tenant to records in another', async () => {
	const { model, env, save, notify } = exportWorkspace();
	const query = vi.spyOn(env.api, 'exportTenantData');
	vi.spyOn(env.account, 'exportTenantData').mockImplementationOnce(async () => {
		env.as('besi@stille.ch', 'Stille Physio');
		return {};
	});
	await model.exportData();
	expect(query).not.toHaveBeenCalled();
	expect(save).not.toHaveBeenCalled();
	expect(notify.success).not.toHaveBeenCalled();
	expect(notify.error).toHaveBeenCalledOnce();
	expect(model.busy).toBe(false);
});
it('only confirms a privacy export after passing it to the file store', async () => {
	const { model, save, notify } = exportWorkspace();
	save.mockImplementationOnce(() => {
		throw new Error('save failed');
	});
	await model.exportData();
	expect(save).toHaveBeenCalledOnce();
	expect(notify.success).not.toHaveBeenCalled();
	expect(notify.error).toHaveBeenCalledOnce();
});

it('discards a saved offline version arriving after a workspace change', async () => {
	const { env, source, save } = exportWorkspace();
	const doc = env.db.table('documents').find((row) => row.tenantId === env.context.tenantId())!;
	const offline = {
		read: vi.fn(async () => {
			env.as('besi@stille.ch', 'Stille Physio');
			return new Blob(['previous file']);
		}),
		refresh: vi.fn(),
	};
	const files = new DocumentFiles(
		{ usage: null, history: null, localTrash: null, trash: vi.fn(), recover: vi.fn() },
		{ save, readAsDataUrl: vi.fn() },
		offline,
		source,
	);
	await expect(files.save(doc)).rejects.toMatchObject({ code: 'unauthorized' });
	await expect(files.preview(doc)).rejects.toMatchObject({ code: 'unauthorized' });
	expect(offline.read).toHaveBeenCalledOnce();
	expect(save).not.toHaveBeenCalled();
});

it('checks the tenant before using an invoice link and before downloading its file', async () => {
	const { env, source, save } = exportWorkspace();
	const invoice = env.db.table('invoices').find((row) => row.tenantId === env.context.tenantId())!;
	const documentId = env.db.table('documents').find((row) => row.tenantId === invoice.tenantId)!.id;
	const url = vi.fn(async () => {
		env.as('besi@stille.ch', 'Stille Physio');
		return 'data:application/pdf;base64,QQ==';
	});
	const files = new InvoiceFiles(url, { save }, source);
	await expect(files.save({ ...invoice, documentId })).rejects.toMatchObject({ code: 'unauthorized' });
	await expect(files.save({ ...invoice, documentId })).rejects.toMatchObject({ code: 'unauthorized' });
	expect(url).toHaveBeenCalledOnce();
	expect(save).not.toHaveBeenCalled();
});
