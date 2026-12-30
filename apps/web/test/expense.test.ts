import { expenseSchema } from '@clinks/contracts/forms/finance';
import { financeSchemas } from '@clinks/contracts/workspace/finance';
import { expect, it } from 'vitest';

const expense = {
	date: '2026-11-22',
	description: 'Material',
	vatRate: 0,
	category: 'material',
	receiptId: null,
	status: 'open',
	supplier: '',
};

it.each([expenseSchema, financeSchemas.expenses])('guards the expense limit in the form and the upload', (schema) => {
	const parse = (amount: number) => schema.safeParse({ ...expense, amount });
	expect(parse(2_147_483_647).success).toBe(true);
	expect(parse(2_147_483_648).success).toBe(false);
	expect(parse(1).success).toBe(true);
	expect(parse(0).success).toBe(false);
});

import { describe, vi } from 'vitest';
import { createWorkspaceApi } from '../src/lib/data/workspace-api.ts';
import { ExpensesModel } from '../src/lib/features/finance/expenses.svelte.ts';
import { workspaceActions } from '../src/lib/state/actions.ts';
import { syncedWorkspaceTables } from '../src/lib/sync/synced-workspace-tables.ts';
import { localize, setup } from './support/demo.ts';
import { syncedStore } from './support/synced-store.ts';

function fixture(sqlite: boolean) {
	const env = setup();
	const user = env.as('besi@stille.ch', 'Stille Physio');
	const session = { user, tenantId: env.context.tenantId(), scopeVersion: 0 };
	const store = syncedStore(['documents', 'expenses']);
	const api = sqlite ? createWorkspaceApi(syncedWorkspaceTables(store, env.context, env.db), env.context) : env.api;
	const notify = { error: vi.fn(), success: vi.fn() };
	const readAsDataUrl = vi.fn(async () => 'data:text/plain;base64,QUJD');
	const model = new ExpensesModel({
		...workspaceActions(localize, notify, () => session.scopeVersion),
		api,
		session,
		notify,
		changes: env.db,
		platform: { files: { readAsDataUrl } },
		documentFiles: { preview: vi.fn() },
	});
	model.start(null);
	model.value.description = 'Paper';
	model.amount = 750;
	const file = new File(['ABC'], 'Expense-proof.txt', { type: 'text/plain' });
	model.receipt = file;
	const files = () => api.documents.list((row) => row.name === file.name);
	const entries = () => api.expenses.list((row) => row.description === 'Paper');
	return { env, session, store, api, model, notify, readAsDataUrl, file, files, entries };
}

for (const sqlite of [false, true]) {
	describe(sqlite ? 'SQLite receipts' : 'demo receipts', () => {
		it('checks the expense before opening the receipt', async () => {
			const { model, readAsDataUrl, files, entries } = fixture(sqlite);
			model.amount = 2_147_483_648;
			expect(await model.save()).toBe(false);
			expect(model.fields.amount).toContain('error.ws.expense.amount_limit');
			expect(readAsDataUrl).not.toHaveBeenCalled();
			expect(await files()).toHaveLength(0);
			expect(await entries()).toHaveLength(0);
		});

		it('saves both links in one commit, without an intermediate, unattached version', async () => {
			const { model, store, env, files, entries } = fixture(sqlite);
			const db = await store.database();
			const write = vi.spyOn(db, 'writeTransaction');
			const auditBefore = env.db.table('audit').length;
			expect(await model.save()).toBe(true);
			const docs = await files(),
				expenses = await entries();
			expect(docs).toHaveLength(1);
			expect(expenses).toHaveLength(1);
			expect(docs[0].revision).toBe(1);
			expect(docs[0].targets).toEqual([{ kind: 'expense', id: expenses[0].id }]);
			expect(expenses[0].receiptId).toBe(docs[0].id);
			if (sqlite) expect(write).toHaveBeenCalledOnce();
			else expect(env.db.table('audit')).toHaveLength(auditBefore + 2);
		});

		it('keeps the selected file for retry but rolls its row and audit back after an expense conflict', async () => {
			const { env, model, api, files, file, entries } = fixture(sqlite);
			model.receipt = null;
			expect(await model.save()).toBe(true);
			const [saved] = await entries();
			model.start(saved);
			model.receipt = file;
			const newer = await api.expenses.update(saved.id, saved.revision, { amount: 980 });
			const count = env.db.table('audit').length;
			expect(await model.save()).toBe(false);
			expect(model.receipt).toBe(file);
			expect(await files()).toHaveLength(0);
			expect(env.db.table('audit')).toHaveLength(count);
			expect((await entries())[0].amount).toBe(980);
			model.start(newer);
			model.receipt = file;
			expect(await model.save()).toBe(true);
			expect((await files())[0].targets).toEqual([{ kind: 'expense', id: saved.id }]);
			expect(await entries()).toHaveLength(1);
		});

		it('keeps a late receipt out of a different editing session', async () => {
			const { model, readAsDataUrl, session, files, entries, notify } = fixture(sqlite);
			readAsDataUrl.mockImplementationOnce(async () => {
				session.scopeVersion += 2;
				return 'data:text/plain;base64,QUJD';
			});
			expect(await model.save()).toBe(false);
			expect(await files()).toHaveLength(0);
			expect(await entries()).toHaveLength(0);
			expect(notify.error).not.toHaveBeenCalled();
		});
	});
}
