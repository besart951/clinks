import assert from 'node:assert/strict';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { uuid } from '../../src/crypto.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
beforeAll(async () => {
	api = await startApi();
});
afterAll(async () => {
	await api?.stop();
});

async function adminId(tenantId: string) {
	return api.owner
		.selectFrom('memberships')
		.select('userId')
		.where('tenantId', '=', tenantId)
		.executeTakeFirstOrThrow()
		.then((row) => row.userId);
}

function receipt(userId: string, document = uuid(), expense = uuid()) {
	return [
		{
			op: 'PUT',
			table: 'documents',
			id: document,
			data: {
				name: 'Beleg',
				mime_type: 'text/plain',
				size: 4,
				data_url: 'data:text/plain;base64,VGVzdA==',
				targets: JSON.stringify([{ kind: 'expense', id: expense }]),
				uploaded_by: userId,
			},
		},
		{
			op: 'PUT',
			table: 'expenses',
			id: expense,
			data: {
				date: '2026-11-22',
				description: 'Papier',
				supplier: 'Laden',
				category: 'material',
				amount: 1500,
				vat_rate: 810,
				receipt_id: document,
				status: 'open',
			},
		},
	] as const;
}
async function write(token: string, ops: readonly unknown[]) {
	return api.client().call('POST', '/sync/write', { token, body: { ops } });
}

async function absent(id: string) {
	assert.equal(await api.owner.selectFrom('documents').select('id').where('id', '=', id).executeTakeFirst(), undefined);
}
describe('receipt uploads', () => {
	it('resolves both directions of a new receipt in an ordinary write and still applies later edits', async () => {
		const owner = await api.administrator('receipt-device@example.test', 'Papier AG');
		const [file, expense] = receipt(await adminId(owner.tenantId));
		const ops = [file, { ...expense, data: { ...expense.data, amount: 2_147_483_647 } }];
		assert.equal((await write(owner.token, ops)).status, 200);
		assert.equal((await write(owner.token, ops)).status, 200);
		const stored = await api.owner
			.selectFrom('expenses')
			.innerJoin('documents', 'documents.id', 'expenses.receiptId')
			.select(['expenses.amount', 'documents.targets', 'documents.id'])
			.where('expenses.id', '=', expense.id)
			.executeTakeFirstOrThrow();
		assert.equal(stored.id, file.id);
		assert.equal(stored.amount, 2_147_483_647);
		assert.deepEqual(stored.targets, [{ kind: 'expense', id: expense.id }]);
		assert.equal(
			(await write(owner.token, [{ op: 'PATCH', table: 'expenses', id: expense.id, data: { description: 'A4' } }]))
				.status,
			200,
		);
		assert.equal(
			(
				await api.owner
					.selectFrom('expenses')
					.select('description')
					.where('id', '=', expense.id)
					.executeTakeFirstOrThrow()
			).description,
			'A4',
		);
	});

	it('rejects missing, foreign and uncommitted expenses and rolls back the document', async () => {
		const owner = await api.administrator('receipt-origin@example.test', 'Receipt AG');
		const other = await api.administrator('receipt-outsider@example.test', 'Outside AG');
		const [file, expense] = receipt(await adminId(owner.tenantId));
		const [foreign] = receipt(await adminId(other.tenantId), uuid(), expense.id);
		assert.equal((await write(owner.token, [file])).status, 400);
		await absent(file.id);
		assert.equal(
			(await write(owner.token, [file, { ...expense, data: { ...expense.data, amount: 2_147_483_648 } }])).status,
			400,
		);
		await absent(file.id);
		assert.equal((await write(owner.token, [{ ...expense, data: { ...expense.data, receipt_id: null } }])).status, 200);
		assert.equal((await write(other.token, [foreign])).status, 400);
		await absent(foreign.id);
	});

	it('imports linked receipts atomically, preserves later edits on retry, and refuses foreign recipients', async () => {
		const owner = await api.administrator('modules-owner@example.ch', 'Module AG');
		const other = await api.administrator('modules-other@example.ch', 'Other AG');
		const document = uuid(),
			expense = uuid();
		const ops = [...receipt(await adminId(owner.tenantId), document, expense)];
		const stranger = await adminId(other.tenantId);
		const clerk = await api.member(owner, 'receipt-clerk@example.test', ['documents.write', 'finance.write']);
		assert.equal((await clerk.browser.call('POST', '/sync/import', { token: clerk.token, body: { ops } })).status, 403);
		const migrate = () => owner.browser.call('POST', '/sync/import', { token: owner.token, body: { ops } });
		assert.equal((await migrate()).status, 200);
		assert.equal(
			(await write(owner.token, [{ op: 'PATCH', table: 'expenses', id: expense, data: { description: 'Papier A4' } }]))
				.status,
			200,
		);
		assert.equal((await migrate()).status, 200);
		const stored = await api.owner
			.selectFrom('expenses')
			.selectAll()
			.where('id', '=', expense)
			.executeTakeFirstOrThrow();
		assert.equal(stored.description, 'Papier A4');
		assert.equal(stored.receiptId, document);
		assert.equal(stored.revision, 2);
		assert.equal(
			(
				await write(owner.token, [
					{
						op: 'PUT',
						table: 'notifications',
						id: uuid(),
						data: {
							user_id: stranger,
							kind: 'assignment',
							message: JSON.stringify({ key: 'ui.ws.notification.assigned', params: { target: 'Aufgabe' } }),
							href: '/planner',
							is_read: 0,
						},
					},
				])
			).status,
			400,
		);
		assert.equal(
			(await write(other.token, [{ op: 'PUT', table: 'expenses', id: uuid(), data: ops[1].data }])).status,
			400,
		);
	});
});
