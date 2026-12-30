import assert from 'node:assert/strict';
import { qrReference } from '@clinks/domain/qr-bill';
import { afterAll, beforeAll, it } from 'vitest';
import { uuid } from '../../src/crypto.ts';
import { duringChange } from './concurrent-write.ts';
import { invoiceRow, personPartyOps } from './fixtures.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
let admin: Awaited<ReturnType<Api['administrator']>>;
beforeAll(async () => {
	api = await startApi();
	admin = await api.administrator('payment@example.ch', 'Bank AG');
});
afterAll(async () => {
	await api?.stop();
});

const post = (path: string, body: unknown) => admin.browser.call('POST', path, { token: admin.token, body });

async function issue() {
	const { id: partyId, ops } = personPartyOps();
	await post('/sync/write', { ops });
	const id = uuid();
	const result = await post('/sync/write', {
		ops: [{ op: 'PUT', table: 'invoices', id, data: invoiceRow(partyId, { status: 'open' }) }],
	});
	assert.equal(result.status, 200, JSON.stringify(result.body));
	return api.owner.selectFrom('invoices').select(['id', 'number']).where('id', '=', id).executeTakeFirstOrThrow();
}

function deposit(reference = '', amount = '99.00', date = '2026-12-20') {
	const content = `<Document><BkToCstmrStmt><Stmt><Ntry><CdtDbtInd>CRDT</CdtDbtInd>
		<BookgDt><Dt>${date}</Dt></BookgDt><AcctSvcrRef>${uuid()}</AcctSvcrRef>
		<Amt Ccy="CHF">${amount}</Amt><RmtInf><Strd><CdtrRefInf><Ref>${reference}</Ref></CdtrRefInf></Strd></RmtInf>
	</Ntry></Stmt></BkToCstmrStmt></Document>`;
	return post('/finance/bank-imports', { fileName: 'statement.xml', content });
}

function duringCancellation<T>(id: string, operation: () => Promise<T>) {
	return duringChange(
		api.owner,
		(tx) => tx.updateTable('invoices').set({ status: 'cancelled' }).where('id', '=', id).execute(),
		operation,
	);
}

async function checkUnpaid(invoiceId: string, importId: string) {
	const invoice = await api.owner
		.selectFrom('invoices')
		.select('payments')
		.where('id', '=', invoiceId)
		.executeTakeFirstOrThrow();
	assert.deepEqual(invoice.payments, []);
	const entry = await api.owner
		.selectFrom('bankEntries')
		.select(['invoiceId', 'status'])
		.where('importId', '=', importId)
		.executeTakeFirstOrThrow();
	assert.deepEqual(entry, { invoiceId: null, status: 'open' });
}

it('leaves the credit open when the matched invoice is cancelled during import', async () => {
	const invoice = await issue();
	const result = await duringCancellation(invoice.id, () => deposit(qrReference(String(invoice.number))));
	assert.equal(result.status, 201, JSON.stringify(result.body));
	assert.equal(result.body.booked, 0);
	await checkUnpaid(invoice.id, result.body.id);
});

it('rejects manual assignment when the invoice is cancelled concurrently', async () => {
	const invoice = await issue();
	const imported = await deposit();
	assert.equal(imported.status, 201, JSON.stringify(imported.body));
	const entry = await api.owner
		.selectFrom('bankEntries')
		.select('id')
		.where('importId', '=', imported.body.id)
		.executeTakeFirstOrThrow();
	const result = await duringCancellation(invoice.id, () =>
		post(`/finance/bank-entries/${entry.id}/assign`, { invoiceId: invoice.id }),
	);
	assert.equal(result.status, 400);
	assert.equal(result.body.error.code, 'error.ws.invoice_not_issued');
	await checkUnpaid(invoice.id, imported.body.id);
});

it.each([
	['0.00', '2026-12-20'],
	['21474836.48', '2026-12-20'],
	['50.00', '2026-02-30'],
])('rejects an unbookable credit of %s on %s before archiving', async (amount, date) => {
	const result = await deposit('', amount, date);
	assert.equal(result.status, 400);
	assert.equal(result.body.error.code, 'error.ws.bank_file_invalid');
});
