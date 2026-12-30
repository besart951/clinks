import { fileHash, lockedDocument } from '../documents/locked-document.ts';
import type { BankEntryView, BankImportInput, BankImportView } from '@clinks/contracts/finance';
import { CamtError, creditMatcher, parseCamt, paymentSuggestions } from '@clinks/domain/camt';
import { newId, type InvoiceId } from '@clinks/domain/ids';
import type { Invoice } from '@clinks/domain/invoices';
import { type MockBankEntry, type MockBankImport, type TableTransaction } from '../../data/database.ts';
import type { BankImportsService } from '../../data/finance/bank-imports.ts';
import { appendAudit, type RequestContext } from '../../data/repository.ts';
import { allowedCaller, recheckCaller, mockError } from '../repository.ts';

/**
 * The demo's stand-in for bank file imports (apps/api services/finance/bank-imports.ts): the same parser and matching,
 * the file kept as a locked document in «Zahlungseingänge», payments booked on the invoices.
 */
export class MockBankImports implements BankImportsService {
	readonly #db: TableTransaction;
	readonly #context: RequestContext;

	constructor(db: TableTransaction, context: RequestContext) {
		this.#db = db;
		this.#context = context;
	}

	async import(file: { name: string; content: string }): Promise<BankImportView> {
		const scope = allowedCaller(this.#context, 'finance.write');
		const input: BankImportInput = { fileName: file.name, content: file.content };
		const bytes = new TextEncoder().encode(input.content);
		const sha256 = await fileHash(bytes);
		return this.#db.request(() => {
			const { tenantId, actorId } = recheckCaller(this.#context, 'finance.write', scope);
			const known = this.#db.table('bankImports').find((row) => row.tenantId === tenantId && row.sha256 === sha256);
			if (known) return { ...view(known), repeated: true };
			let file;
			try {
				file = parseCamt(input.content);
			} catch (error) {
				if (error instanceof CamtError) throw mockError(this.#context, 'validation', 'error.ws.bank_file_invalid');
				throw error;
			}
			const tenant = this.#db.table('tenants').find((row) => row.id === tenantId)!;
			const user = this.#db.table('users').find((row) => row.id === actorId);
			const { document, rows } = lockedDocument(this.#db, {
				tenantId,
				actorId,
				bytes,
				name: input.fileName,
				mimeType: 'application/xml',
				targets: [],
				folderName: tenant.locale === 'en-US' ? 'Payments received' : 'Zahlungseingänge',
			});
			if (rows.folders) this.#db.table('folders').push(...rows.folders);
			this.#db.table('documents').push(document);

			const record: MockBankImport = {
				id: newId(),
				tenantId,
				fileName: input.fileName,
				kind: file.kind,
				importedAt: new Date().toISOString(),
				importedBy: user ? `${user.firstName} ${user.lastName}`.trim() : '',
				credits: file.credits.length,
				booked: 0,
				duplicates: 0,
				sha256,
				documentId: document.id,
			};
			const match = creditMatcher(this.#invoices(tenantId));
			const entries = this.#db.table('bankEntries');
			const knownRefs = new Set(entries.filter((entry) => entry.tenantId === tenantId).map((entry) => entry.bankRef));
			for (const credit of file.credits) {
				if (knownRefs.has(credit.bankRef)) {
					record.duplicates++;
					continue;
				}
				const invoice = match(credit);
				const entry: MockBankEntry = {
					id: newId(),
					tenantId,
					importId: record.id,
					bankRef: credit.bankRef,
					date: credit.date,
					amount: credit.amount,
					currency: credit.currency,
					reference: credit.reference,
					debtor: credit.debtor,
					info: credit.info,
					status: invoice ? 'booked' : 'open',
					invoiceId: invoice?.id ?? null,
				};
				entries.push(entry);
				knownRefs.add(credit.bankRef);
				if (invoice) {
					this.#book(invoice, entry, actorId);
					record.booked++;
				}
			}
			this.#db.table('bankImports').push(record);
			return { ...view(record), repeated: false };
		}, ['bankImports', 'bankEntries', 'invoices', 'documents', 'folders', 'audit']);
	}

	imports(): Promise<BankImportView[]> {
		return this.#db.request(() => {
			const { tenantId } = allowedCaller(this.#context, 'finance.read');
			return this.#db
				.table('bankImports')
				.filter((row) => row.tenantId === tenantId)
				.sort((left, right) => right.importedAt.localeCompare(left.importedAt))
				.slice(0, 20)
				.map((row) => ({ ...view(row), repeated: false }));
		});
	}

	openEntries(): Promise<BankEntryView[]> {
		return this.#db.request(() => {
			const { tenantId } = allowedCaller(this.#context, 'finance.read');
			const invoices = this.#invoices(tenantId);
			const names = new Map(
				this.#db
					.table('parties')
					.filter((row) => row.tenantId === tenantId)
					.map((party) => [party.id, party.displayName]),
			);
			const suggest = paymentSuggestions(invoices, (invoice) => names.get(invoice.partyId) ?? '');
			return this.#db
				.table('bankEntries')
				.filter((entry) => entry.tenantId === tenantId && entry.status === 'open')
				.sort((left, right) => right.date.localeCompare(left.date))
				.map(({ tenantId: _tenant, bankRef: _ref, ...entry }) => ({
					...entry,
					suggestions: suggest(entry),
				}));
		});
	}

	assign(entryId: string, invoiceId: InvoiceId): Promise<void> {
		return this.#db.request(() => {
			const { tenantId, actorId } = allowedCaller(this.#context, 'finance.write');
			const entry = this.#open(entryId, tenantId);
			if (entry.currency !== 'CHF') throw mockError(this.#context, 'validation', 'error.ws.bank_currency');
			const invoice = this.#invoices(tenantId).find((candidate) => candidate.id === invoiceId);
			if (!invoice) throw mockError(this.#context, 'validation', 'error.ws.invoice_not_issued');
			entry.status = 'booked';
			entry.invoiceId = invoice.id;
			this.#book(invoice, entry, actorId);
		}, ['bankEntries', 'invoices', 'audit']);
	}

	/** The demo's export already holds its bank files with the rest of the workspace. */
	async exportAll(): Promise<Record<string, unknown[]>> {
		return {};
	}

	ignore(entryId: string): Promise<void> {
		return this.#db.request(() => {
			const { tenantId } = allowedCaller(this.#context, 'finance.write');
			this.#open(entryId, tenantId).status = 'ignored';
		}, ['bankEntries']);
	}

	#book(invoice: Invoice, entry: MockBankEntry, actorId: NonNullable<ReturnType<RequestContext['actorId']>>) {
		const stored = this.#db.table('invoices').find((row) => row.id === invoice.id && row.tenantId === entry.tenantId)!;
		const payments = [...stored.payments, { date: entry.date, amount: entry.amount, entryId: entry.id }];
		this.#db.replace(
			'invoices',
			this.#db
				.table('invoices')
				.map((row) =>
					row === stored ? { ...row, payments, revision: row.revision + 1, updatedAt: new Date().toISOString() } : row,
				),
		);
		appendAudit(this.#db, {
			tenantId: stored.tenantId,
			actorId,
			action: 'invoice.payment_booked',
			target: { kind: 'invoice', id: stored.id, label: stored.number },
		});
	}

	#invoices(tenantId: string) {
		return this.#db
			.table('invoices')
			.filter((row) => row.tenantId === tenantId && row.status !== 'draft' && row.status !== 'cancelled');
	}

	#open(entryId: string, tenantId: string) {
		const entry = this.#db.table('bankEntries').find((row) => row.id === entryId && row.tenantId === tenantId);
		if (!entry) throw mockError(this.#context, 'not_found', 'error.ws.not_found');
		if (entry.status !== 'open') throw mockError(this.#context, 'conflict', 'error.ws.bank_entry_done');
		return entry;
	}
}

function view({ tenantId: _tenant, sha256: _sha, documentId: _document, ...row }: MockBankImport) {
	return row;
}
