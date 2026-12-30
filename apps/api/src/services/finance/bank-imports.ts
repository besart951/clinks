import type { BankEntryView, BankImportInput, BankImportView } from '@clinks/contracts/finance';
import type { AccessClaims } from '../../tokens.ts';
import type { Caller, Services } from '../context.ts';
import { withPermission } from '../permissions.ts';
import { assignCredit, ignoreCredit } from './bank-entries.ts';
import { postCredits } from './bank-posting.ts';
import { importView, openCredits, recentStatements } from './bank-queries.ts';
import { archiveStatement } from './bank-statements.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'stores'>;

/**
 * Payments from e-banking files (camt.054, camt.053): each booked credit is matched by its QR or Creditor
 * Reference and booked on the invoice; the rest waits to be assigned by hand. The file is archived, its bank
 * entry references keep a second import of the same credits from booking anything.
 */
export class BankImportService {
	readonly #services: Dependencies;
	constructor(services: Dependencies) {
		this.#services = services;
	}

	import(claims: AccessClaims, input: BankImportInput, caller: Caller): Promise<BankImportView> {
		return withPermission(this.#services.db, claims, 'finance.write', async (tx, scope) => {
			const statement = await archiveStatement(tx, this.#services, scope, input);
			if (!statement.repeated)
				await postCredits(tx, scope, caller, this.#services.now, statement.id, statement.credits);
			return importView(tx, statement.id, statement.repeated);
		});
	}

	imports(claims: AccessClaims): Promise<BankImportView[]> {
		return withPermission(this.#services.db, claims, 'finance.read', recentStatements);
	}

	/**
	 * The workspace's finance records beyond sync, for the data export: send log (without link tokens), bank files
	 * and their credits.
	 */
	exportAll(claims: AccessClaims) {
		return withPermission(this.#services.db, claims, 'finance.read', async (tx) => ({
			invoiceSends: await tx.selectFrom('invoiceSends').selectAll().orderBy('sentAt').execute(),
			bankImports: await tx.selectFrom('bankImports').selectAll().orderBy('importedAt').execute(),
			bankEntries: await tx.selectFrom('bankEntries').selectAll().orderBy('bookedOn').execute(),
		}));
	}

	/** Credits still to assign, each with up to three invoices it may pay. */
	openEntries(claims: AccessClaims): Promise<BankEntryView[]> {
		return withPermission(this.#services.db, claims, 'finance.read', openCredits);
	}

	/** Books an open credit on an invoice chosen by hand. */
	assign(claims: AccessClaims, entryId: string, invoiceId: string, caller: Caller) {
		return withPermission(this.#services.db, claims, 'finance.write', (tx, scope) =>
			assignCredit(tx, scope, caller, this.#services.now, entryId, invoiceId),
		);
	}

	/** Leaves a credit that pays no invoice (a refund, a transfer) out of the list. */
	ignore(claims: AccessClaims, entryId: string, caller: Caller) {
		return withPermission(this.#services.db, claims, 'finance.write', (tx, scope) =>
			ignoreCredit(tx, scope, caller, entryId),
		);
	}
}
