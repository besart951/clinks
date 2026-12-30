import assert from 'node:assert/strict';
import { describe, expect, it, vi } from 'vitest';
import { newId, type DocumentId } from '@clinks/domain/ids';
import { linkAttempts } from '@clinks/domain/invoicing';
import { toContactable } from '@clinks/domain/party-contactable';
import { buildPartyAggregateFromCache } from '../src/lib/data/parties/aggregate.ts';
import { MockInvoiceArchive } from '../src/lib/demo/finance/invoice-archive.ts';
import { demoInvoiceLinks } from '../src/lib/demo/finance/invoice-links.ts';
import { demoInvoiceSends } from '../src/lib/demo/finance/invoice-sends.ts';
import { checkPhysioInvoiceWrite } from '../src/lib/demo/finance/physio-billing.ts';
import { setup } from './support/demo.ts';

function issued() {
	const env = setup();
	const { db, context } = env;
	env.as('besi@stille.ch', 'Stille Physio');
	const tenantId = context.tenantId()!;
	const invoice = db.table('invoices').find((row) => row.tenantId === tenantId && row.status === 'open')!;
	invoice.dueDate = '2020-01-01';
	invoice.reminderLevel = 0;
	invoice.payments = [];
	const doc = db.table('documents').find((row) => row.tenantId === tenantId)!;
	invoice.documentId = doc.id;
	const archive = new MockInvoiceArchive(db, context);
	const sends = { ...demoInvoiceSends(db, context, archive), ...demoInvoiceLinks(db.recipient, context) };
	const document = { ...doc, id: newId<DocumentId>() };
	const render = vi
		.spyOn(archive, 'render')
		.mockResolvedValue({ document, bytes: new Uint8Array(), sha256: 'test', rows: { documents: [document] } });
	const zip = toContactable(buildPartyAggregateFromCache(db, tenantId, invoice.partyId)!, 'billing').address?.zip;
	const input = { to: 'customer@example.org', method: 'attachment' } as const;
	return { ...env, tenantId, sends, invoice, zip, input, render, document };
}

async function link() {
	const env = issued();
	const { sends, invoice, input, db, zip } = env;
	expect(zip).toBeTruthy();
	const sent = await sends.send(invoice.id, input);
	const row = db.table('invoiceSends').find((r) => r.id === sent.id)!;
	const token = 'example';
	Object.assign(row, { method: 'link', token, linkExpiresAt: new Date(Date.now() + 86_400_000).toISOString() });
	return { ...env, row, token, postcode: zip! };
}

describe('physio invoice drafts', () => {
	it('checks a draft against the selected patient, including a change of recipient', () => {
		const env = setup();
		env.as('besi@stille.ch', 'Stille Physio');
		const { db, context } = env;
		const prescription = db.table('prescriptions').find((row) => row.tenantId === context.tenantId())!;
		const invoice = db
			.table('invoices')
			.find((row) => row.tenantId === context.tenantId() && row.partyId !== prescription.partyId)!;
		const draft = {
			...invoice,
			kind: 'invoice' as const,
			status: 'draft' as const,
			appointmentIds: [],
			physioCase: {
				law: 'KVG',
				reason: 'disease',
				diagnosis: '',
				prescriptionId: prescription.id,
				referrerGln: '',
				sex: null,
				billingMode: 'tiers_garant',
			} as const,
		};
		const matching = { ...draft, partyId: prescription.partyId };
		const mismatch = { serverCode: 'error.ws.invoice.recipient_mismatch' };
		assert.throws(() => checkPhysioInvoiceWrite(db, context, null, draft), mismatch);
		assert.doesNotThrow(() => checkPhysioInvoiceWrite(db, context, null, matching));
		assert.throws(() => checkPhysioInvoiceWrite(db, context, matching, { ...draft, physioCase: null }), mismatch);
		const tariff = {
			description: 'Behandlung',
			quantity: 1,
			unitPrice: 5425,
			vatRate: 0,
			code: '7301',
			points: 48,
			pointValue: 1130,
		} as const;
		assert.throws(() => checkPhysioInvoiceWrite(db, context, null, { ...draft, physioCase: null, lines: [tariff] }), {
			serverCode: 'error.ws.physio.case_required',
		});
	});
});

describe('invoice links', () => {
	it('counts failed attempts exactly once in memory and in the saved snapshot', async () => {
		const { db, sends, row, token, postcode, storage } = await link();
		const changed = vi.fn();
		db.on(changed);
		for (let attempt = 1; attempt <= linkAttempts; attempt++) {
			await expect(sends.open(token, 'wrong')).rejects.toMatchObject({
				code: attempt === linkAttempts ? 'locked' : 'validation',
			});
			expect(db.table('invoiceSends').find((r) => r.id === row.id)!.attempts).toBe(attempt);
			expect(changed).toHaveBeenCalledTimes(attempt);
		}
		expect([...storage.values.values()].some((value) => value.includes('"attempts":' + linkAttempts))).toBe(true);
		await expect(sends.open(token, postcode)).rejects.toMatchObject({ code: 'locked' });
		expect(changed).toHaveBeenCalledTimes(linkAttempts);
	});
	it('rejects unrelated documents and unavailable invoices without counting an open', async () => {
		const { db, sends, token, postcode, row, as } = await link();
		row.documentId = newId<DocumentId>();
		await expect(sends.open(token, postcode)).rejects.toMatchObject({ code: 'not_found' });
		const saved = db.table('invoiceSends').find((r) => r.id === row.id)!;
		expect(saved.openCount).toBe(0);
		as('besi@stille.ch', 'Stille Spitex Seeland');
		expect(sends.demoLink(row.id)).toBeNull();
		saved.invoiceId = db.table('invoices').find((r) => r.tenantId !== row.tenantId)!.id;
		await expect(sends.linkDetails(token)).rejects.toMatchObject({ code: 'not_found' });
	});
	it('leaves no partial attempt after a storage failure', async () => {
		const { db, sends, row, storage, token } = await link();
		storage.limit = 0;
		await expect(sends.open(token, 'wrong')).rejects.toMatchObject({ code: 'storage_full' });
		expect(db.table('invoiceSends').find((r) => r.id === row.id)!.attempts).toBe(0);
	});
});

describe('invoice reminders', () => {
	it('publishes the archive, invoice and mail together in one transaction', async () => {
		const { db, sends, invoice, input, document } = issued();
		const changes: string[] = [];
		db.on((table) => changes.push(table));
		const sent = await sends.remind(invoice.id, input);
		expect(sent.documentId).toBe(document.id);
		expect(changes).toEqual(['invoices', 'documents', 'folders', 'invoiceSends', 'mails', 'audit']);
	});
	it('does not persist an archive or reminder when delivery fails', async () => {
		const { db, sends, invoice, input, storage } = issued();
		const before = structuredClone(storage.values);
		const changed = vi.fn();
		db.on(changed);
		db.replace('partyAddresses', []);
		await expect(sends.remind(invoice.id, { ...input, method: 'link' })).rejects.toMatchObject({
			serverCode: 'error.ws.invoice_link_no_postcode',
		});
		expect(changed).not.toHaveBeenCalled();
		expect(storage.values).toEqual(before);
		expect(db.table('invoices').find((row) => row.id === invoice.id)!.reminders).toEqual([]);
	});
	it('rechecks the active account and tenant after rendering the PDF', async () => {
		const { db, sends, invoice, input, as } = issued();
		const send = sends.remind(invoice.id, input);
		as('besi@stille.ch', 'Stille Spitex Seeland');
		await expect(send).rejects.toMatchObject({ code: 'forbidden' });
		expect(db.table('invoiceSends')).toHaveLength(0);
	});
});

describe('demo invoice numbering', () => {
	it('numbers concurrent creations inside the write for each tenant and year, keeping deleted numbers reserved', async () => {
		const { api, invoice, as } = issued();
		const draft = {
			...invoice,
			number: 'input',
			status: 'draft' as const,
			issueDate: '2095-01-02',
			dueDate: '2095-02-01',
			appointmentIds: [],
			documentId: null,
			pdfSha256: null,
			physioCase: null,
			lines: [{ description: 'A', quantity: 1, unitPrice: 1, vatRate: 0 as const }],
		};
		const [a, b] = await Promise.all([api.invoices.create(draft), api.invoices.create(draft)]);
		expect([a.number, b.number].sort()).toEqual(['2095-0001', '2095-0002']);
		const changed = await api.invoices.update(a.id, a.revision, { number: 'input' });
		expect(changed.number).toBe(a.number);
		await api.invoices.remove(b.id);
		expect((await api.invoices.create(draft)).number).toBe('2095-0003');
		expect((await api.invoices.restore(b)).number).toBe(b.number);
		as('besi@stille.ch', 'Stille Spitex Seeland');
		const [other] = await api.parties.list();
		expect((await api.invoices.create({ ...draft, partyId: other.id })).number).toBe('2095-0001');
	});
});

describe('issued document archive', () => {
	it('does not attach a rendered document after switching tenants during the first send', async () => {
		const { db, as, invoice, input, sends, document } = issued();
		invoice.documentId = null;
		const pending = sends.send(invoice.id, input);
		as('besi@stille.ch', 'Stille Spitex Seeland');
		await expect(pending).rejects.toMatchObject({ code: 'forbidden' });
		expect(db.table('invoices').find((row) => row.id === invoice.id)?.documentId).toBeNull();
		expect(db.table('documents').some((row) => row.id === document.id)).toBe(false);
	});

	it('does not replace a newer archive or leave a duplicate document behind', async () => {
		const { db, invoice, input, sends, document } = issued();
		const saved = invoice.documentId;
		invoice.documentId = null;
		const pending = sends.send(invoice.id, input);
		invoice.documentId = saved;
		invoice.revision++;
		const sent = await pending;
		expect(sent.documentId).toBe(saved);
		expect(db.table('documents').some((row) => row.id === document.id)).toBe(false);
	});
});

it.each(['send', 'remind'] as const)(
	'blocks %s for tiers payant before the mock creates a PDF or mail',
	async (operation) => {
		const { db, sends, invoice, input, render } = issued();
		invoice.physioCase = {
			billingMode: 'tiers_payant',
			law: 'VVG',
			reason: 'disease',
			prescriptionId: null,
			referrerGln: '',
			diagnosis: '',
			sex: null,
		};
		const count = db.table('invoiceSends').length;
		await expect(sends[operation](invoice.id, input)).rejects.toMatchObject({ code: 'conflict' });
		expect(render).not.toHaveBeenCalled();
		expect(db.table('invoiceSends')).toHaveLength(count);
	},
);
