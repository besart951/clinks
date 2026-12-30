import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { it } from 'vitest';
import { setup } from './support/demo.ts';

async function statement() {
	return {
		name: 'statement.xml',
		content: await readFile(new URL('../../../packages/domain/test/fixtures/camt054.xml', import.meta.url), 'utf8'),
	};
}

it('does not carry a pending statement into the next workspace', async () => {
	const { as, db, bankImports } = setup();
	as('besi@stille.ch', 'Stille Physio');
	const before = ['bankImports', 'bankEntries', 'documents', 'invoices'] as const;
	const snapshot = () => structuredClone(before.map((table) => db.table(table)));
	const original = snapshot();
	const pending = bankImports.import(await statement());
	as('besi@stille.ch', 'Stille Spitex Seeland');
	await assert.rejects(pending, { code: 'forbidden' });
	assert.deepEqual(snapshot(), original);
});

it('keeps foreign credits open when assigning by hand and allows ignoring them', async () => {
	const { as, db, bankImports, context } = setup();
	as('besi@stille.ch', 'Stille Physio');
	const file = await statement();
	const imported = await bankImports.import({ ...file, content: file.content.replaceAll('Ccy="CHF"', 'Ccy="EUR"') });
	const entry = (await bankImports.openEntries()).find((row) => row.importId === imported.id);
	assert.ok(entry);
	assert.deepEqual(entry.suggestions, []);
	const invoice = db.table('invoices').find((row) => row.tenantId === context.tenantId() && row.status === 'open');
	assert.ok(invoice);
	await assert.rejects(bankImports.assign(entry.id, invoice.id), { code: 'validation' });
	await bankImports.ignore(entry.id);
	assert.ok(!(await bankImports.openEntries()).some((row) => row.id === entry.id));
});
