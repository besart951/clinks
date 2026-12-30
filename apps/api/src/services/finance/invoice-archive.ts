import type { Tx } from '@clinks/db/scope';
import { createHash } from 'node:crypto';
import type { Services } from '../context.ts';
import { storeFile } from '../documents/archive.ts';
import type { MemberScope } from '../permissions.ts';
import { invoiceFromRow } from './invoice-rows.ts';
import type { PdfReminder } from '@clinks/invoice-pdf/render';
import type { PrintInvoice } from '../ports/invoice-pdf.ts';
import { printableInvoice } from './invoice-print.ts';
export type ArchivedInvoice = { documentId: string; sha256: string | null };
export interface InvoiceArchiver {
	issue(tx: Tx, scope: MemberScope, invoiceId: string): Promise<ArchivedInvoice | null>;
	reminder(tx: Tx, scope: MemberScope, invoiceId: string, reminder: PdfReminder): Promise<ArchivedInvoice | null>;
}

type Dependencies = Pick<Services, 'now' | 'stores'>;

/** Name of the folder the archived invoices and reminders go into, per workspace language. */
const folderName = { 'de-CH': 'Rechnungen', 'en-US': 'Invoices' } as const;

/**
 * Renders invoices and reminders as PDF/A and archives them once, locked, in the workspace's bucket
 * (Art. 958f OR, Art. 9 GeBüV). The invoice keeps the document and its SHA-256.
 */
export class InvoiceArchive implements InvoiceArchiver {
	readonly #services: Dependencies;
	readonly #print: PrintInvoice;
	constructor(services: Dependencies, print: PrintInvoice) {
		this.#services = services;
		this.#print = print;
	}

	issue(tx: Tx, scope: MemberScope, invoiceId: string) {
		return this.#archive(tx, scope, invoiceId);
	}

	reminder(tx: Tx, scope: MemberScope, invoiceId: string, reminder: PdfReminder) {
		return this.#archive(tx, scope, invoiceId, reminder);
	}

	async #archive(
		tx: Tx,
		scope: MemberScope,
		invoiceId: string,
		reminder?: PdfReminder,
	): Promise<ArchivedInvoice | null> {
		const row = await tx
			.selectFrom('invoices')
			.selectAll()
			.where('tenantId', '=', scope.tenantId)
			.where('id', '=', invoiceId)
			.forUpdate()
			.executeTakeFirst();
		if (!row || row.status === 'draft') return null;
		const invoice = invoiceFromRow(row);
		// A later reminder may use changed billing data. The issued original stays immutable.
		if (!reminder && invoice.documentId) return { documentId: invoice.documentId, sha256: invoice.pdfSha256 ?? null };
		const input = await printableInvoice(tx, invoice);
		const { name, bytes } = await this.#print({ ...input, reminder, now: this.#services.now() });
		const documentId = await this.#store(tx, scope, input.locale, invoiceId, name, bytes);
		const digest = sha256(bytes);
		if (!reminder) {
			await tx
				.updateTable('invoices')
				.set((eb) => ({
					documentId,
					pdfSha256: digest,
					revision: eb('revision', '+', 1),
					updatedAt: this.#services.now(),
				}))
				.where('id', '=', invoiceId)
				.execute();
		}
		return { documentId, sha256: digest };
	}
	#store(tx: Tx, scope: MemberScope, locale: 'de-CH' | 'en-US', invoiceId: string, name: string, bytes: Uint8Array) {
		return storeFile(tx, this.#services, scope, {
			name,
			folder: folderName[locale],
			bytes,
			type: 'application/pdf',
			targets: [{ kind: 'invoice', id: invoiceId }],
			locked: true,
		});
	}
}

function sha256(bytes: Uint8Array) {
	return createHash('sha256').update(bytes).digest('hex');
}
