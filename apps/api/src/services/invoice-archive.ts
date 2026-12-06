import { createHash } from 'node:crypto';
import { invoiceFromRow } from './invoice-rows.ts';
import type { Tx } from '@clinks/db/scope';
import { nodeAssets } from '@clinks/invoice-pdf/node-assets';
import { renderInvoicePdf, type InvoicePdfInput, type PdfReminder } from '@clinks/invoice-pdf/render';
import { physioReclaim } from '@clinks/invoice-pdf/reclaim';
import { loadPhysioBilling } from './physio-billing.ts';
import { emptyAddress } from '@clinks/domain/address';
import { toContactable } from '@clinks/domain/party-contactable';
import type { ProductTranslationKey } from '@clinks/i18n-types';
import { translate } from '../i18n.ts';
import type { Services } from './context.ts';
import { storeFile } from './files.ts';
import { loadPartyAggregate } from './party-loader.ts';

type Scope = { tenantId: string; userId: string };

/** Name of the folder the archived invoices and reminders go into, per workspace language. */
const folderName = { 'de-CH': 'Rechnungen', 'en-US': 'Invoices' } as const;

/**
 * Renders invoices and reminders as PDF/A and archives them once, locked, in the workspace's bucket
 * (Art. 958f OR, Art. 9 GeBüV). The invoice keeps the document and its SHA-256.
 */
export class InvoiceArchive {
	readonly #services: Services;
	constructor(services: Services) {
		this.#services = services;
	}

	/** Archives the PDF of an issued invoice once and returns its document; an archived one keeps its file. */
	async issue(tx: Tx, scope: Scope, invoiceId: string): Promise<string | null> {
		const input = await this.#input(tx, scope.tenantId, invoiceId);
		if (!input) return null;
		if (input.invoice.documentId) return String(input.invoice.documentId);
		const bytes = await renderInvoicePdf(input.pdf, await nodeAssets());
		const name = `${input.pdf.reclaim?.title ?? input.pdf.t('ui.ws.invoice.invoice')} ${input.invoice.number}.pdf`;
		const documentId = await this.#store(tx, scope, input.locale, invoiceId, name, bytes);
		await tx
			.updateTable('invoices')
			.set((eb) => ({
				documentId,
				pdfSha256: sha256(bytes),
				revision: eb('revision', '+', 1),
				updatedAt: this.#services.now(),
			}))
			.where('id', '=', invoiceId)
			.execute();
		return documentId;
	}

	/** Renders and archives a reminder; returns the document and its bytes for sending. */
	async reminder(tx: Tx, scope: Scope, invoiceId: string, reminder: PdfReminder) {
		const input = await this.#input(tx, scope.tenantId, invoiceId);
		if (!input) return null;
		const bytes = await renderInvoicePdf({ ...input.pdf, reminder }, await nodeAssets());
		const name = `${input.pdf.t('ui.ws.pdf.reminder', { level: reminder.level })} ${input.invoice.number}.pdf`;
		const documentId = await this.#store(tx, scope, input.locale, invoiceId, name, bytes);
		return { documentId, bytes, name, sha256: sha256(bytes) };
	}

	async #input(tx: Tx, tenantId: string, invoiceId: string) {
		const row = await tx.selectFrom('invoices').selectAll().where('id', '=', invoiceId).executeTakeFirst();
		if (!row || row.status === 'draft') return null;
		const invoice = invoiceFromRow(row);
		const tenant = await tx
			.selectFrom('tenants')
			.select([
				'name',
				'address',
				'vatNumber',
				'iban',
				'qrIban',
				'brandColor',
				'logoDataUrl',
				'invoiceSettings',
				'locale',
			])
			.where('id', '=', tenantId)
			.executeTakeFirstOrThrow();
		const aggregate = await loadPartyAggregate(tx, invoice.partyId);
		const billing = aggregate ? toContactable(aggregate, 'billing') : null;
		const locale: 'de-CH' | 'en-US' = tenant.locale === 'en-US' ? 'en-US' : 'de-CH';
		const t = (key: string, params?: Record<string, string | number>) =>
			translate(locale, key as ProductTranslationKey, params);
		// Physio by tariff: the archived and sent PDF is the Rückforderungsbeleg with the same QR part.
		const physio = await loadPhysioBilling(tx, tenantId, invoice);
		const date = new Intl.DateTimeFormat(locale, {
			day: '2-digit',
			month: '2-digit',
			year: 'numeric',
			timeZone: 'UTC',
		});
		const pdf: InvoicePdfInput = {
			tenant,
			recipient: billing
				? {
						name: billing.displayName,
						address: billing.address ?? emptyAddress(),
					}
				: null,
			// `date` columns arrive as text (see @clinks/db client), as the PDF wants them.
			invoice,
			locale,
			t,
			reclaim: physio ? physioReclaim(physio, t, (value) => date.format(new Date(`${value}T00:00:00Z`))) : undefined,
			now: this.#services.now(),
		};
		return { invoice, pdf, locale };
	}

	#store(tx: Tx, scope: Scope, locale: 'de-CH' | 'en-US', invoiceId: string, name: string, bytes: Uint8Array) {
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
