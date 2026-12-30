import type { Rappen } from '@clinks/domain/records';
import { today } from '@clinks/domain/dates';
import type { Expense, ExpenseCategory, VatRate } from '@clinks/domain/invoices';
import type { Draft } from '@clinks/contracts/repository';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { expenseSchema } from '@clinks/contracts/forms/finance';
import { expenseReceipt } from '../../data/finance/expense-receipt.ts';
import { validationError } from '../../data/repository.ts';
import { sessionScope } from '../../data/session-scope.ts';
import { prepareDocumentDraft, type FileReaderContext } from '../documents/upload.ts';

type ExpensesContext = FileReaderContext &
	Pick<Workspace, 'changes' | 'fieldErrors' | 'message' | 'run' | 't'> & {
		readonly notify: Pick<Workspace['notify'], 'error' | 'success'>;
		readonly api: Pick<Workspace['api'], 'expenses' | 'saveExpenseReceipt'> & {
			readonly documents: Pick<Workspace['api']['documents'], 'get'>;
		};
		readonly documentFiles: Pick<Workspace['documentFiles'], 'preview'>;
	};

function emptyExpense(): Draft<Expense> {
	return {
		date: today(),
		description: '',
		supplier: '',
		category: 'material',
		amount: 0,
		vatRate: 810,
		receiptId: null,
		status: 'open',
	};
}

/** Expenses with receipts: capture, edit, book. */
export class ExpensesModel {
	readonly resource: Resource<Expense[]>;
	status = $state<'' | 'open' | 'booked'>('');
	category = $state<ExpenseCategory | ''>('');
	editing = $state.raw<Expense | null>(null);
	value = $state<Draft<Expense>>(emptyExpense());
	/** The gross amount as typed in the MoneyInput, in Rappen; `null` while empty or unreadable. */
	amount = $state<Rappen | null>(null);
	receipt = $state<File | null>(null);
	fields = $state<{ [field: string]: string }>({});
	busy = $state(false);
	#initial = '';
	#hiddenId = $state<Expense['id'] | null>(null);
	#workspace: ExpensesContext;

	constructor(workspace: ExpensesContext) {
		this.#workspace = workspace;
		this.resource = new Resource(workspace.changes, ['expenses', 'documents'], async () =>
			(await workspace.api.expenses.list()).toSorted((left, right) => right.date.localeCompare(left.date)),
		);
	}

	#matches(expense: Expense) {
		return (!this.status || expense.status === this.status) && (!this.category || expense.category === this.category);
	}

	get rows(): Expense[] {
		return (this.resource.data ?? []).filter((expense) => this.#matches(expense));
	}

	get hiddenExpense() {
		if (!this.#hiddenId) return;
		return this.resource.data?.find((expense) => expense.id === this.#hiddenId && !this.#matches(expense));
	}

	dismissNotice() {
		this.#hiddenId = null;
	}

	resetFilters() {
		this.status = '';
		this.category = '';
		this.#hiddenId = null;
	}

	get dirty() {
		return !!this.receipt || this.#initial !== JSON.stringify([this.value, this.amount]);
	}

	get total() {
		return this.rows.reduce((sum, expense) => sum + expense.amount, 0);
	}

	start(expense: Expense | null) {
		if (this.busy) return;
		this.editing = expense;
		this.value = expense ? structuredClone($state.snapshot(expense)) : emptyExpense();
		this.amount = expense ? expense.amount : null;
		this.#initial = JSON.stringify([this.value, this.amount]);
		this.receipt = null;
		this.fields = {};
	}

	setVat(rate: string) {
		this.value.vatRate = Number(rate) as VatRate;
	}

	async save(): Promise<boolean> {
		if (this.busy) return false;
		this.busy = true;
		this.fields = {};
		const workspace = this.#workspace;
		const { api } = workspace;
		const { editing, receipt } = this;
		let scope: ReturnType<typeof sessionScope> | undefined;
		try {
			scope = sessionScope(workspace, editing?.tenantId);
			const draft = { ...$state.snapshot(this.value), amount: this.amount ?? 0 };
			const invalid = validationError(expenseSchema, draft, workspace.t);
			if (invalid) throw invalid;
			let saved: Expense;
			if (receipt) {
				const read = await prepareDocumentDraft(workspace, receipt);
				const document = await read();
				scope.check();
				saved = await api.saveExpenseReceipt(expenseReceipt(editing, draft, document));
			} else {
				saved = editing
					? await api.expenses.update(editing.id, editing.revision, draft)
					: await api.expenses.create(draft);
			}
			if (!scope.active()) return false;
			this.#hiddenId = this.#matches(saved) ? null : saved.id;
			this.#workspace.notify.success(this.#workspace.t('ui.ws.expense.saved'));
			return true;
		} catch (error) {
			if (scope && !scope.active()) return false;
			this.fields = this.#workspace.fieldErrors(error);
			if (Object.keys(this.fields).length === 0) this.#workspace.notify.error(this.#workspace.message(error));
			return false;
		} finally {
			this.busy = false;
		}
	}

	async book(expense: Expense) {
		const saved = await this.#workspace.run(
			() => this.#workspace.api.expenses.update(expense.id, expense.revision, { status: 'booked' }),
			{ success: 'ui.ws.expense.booked' },
		);
		if (saved) this.#hiddenId = this.#matches(saved) ? null : saved.id;
	}

	async remove(expense: Expense) {
		const api = this.#workspace.api.expenses;
		await this.#workspace.run(() => api.remove(expense.id), {
			success: 'ui.ws.expense.deleted',
			undo: () => api.restore(expense),
		});
	}

	async receiptPreview(expense: Expense) {
		const id = expense.receiptId;
		if (!id) return null;
		const scope = sessionScope(this.#workspace, expense.tenantId);
		const document = await this.#workspace.api.documents.get(id);
		scope.check();
		const preview = await this.#workspace.documentFiles.preview(document);
		scope.check();
		return preview;
	}
}
