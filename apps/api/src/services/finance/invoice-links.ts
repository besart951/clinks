import { inScope, setScope, type Tx } from '@clinks/db/scope';
import type { InvoiceLinkDetails, InvoiceLinkFile } from '@clinks/contracts/finance';
import { linkAttempts, samePostcode } from '@clinks/domain/invoicing';
import { toContactable } from '@clinks/domain/party-contactable';
import { hashSecret } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import { enforceRateLimit } from '../../rate-limit.ts';
import { audit } from '../audit.ts';
import type { Caller, Services } from '../context.ts';
import { documentUrl } from '../documents/read.ts';
import { findLink } from '../auth/one-time.ts';
import { loadPartyAggregate } from '../parties/aggregate.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'limiter' | 'stores'>;

/**
 * The recipient's side of a secure invoice link: no account, only the token from the mail and the postcode of the
 * billing address. Five wrong postcodes end the link; each opening is counted on the send log.
 */
export class InvoiceLinks {
	readonly #services: Dependencies;
	constructor(services: Dependencies) {
		this.#services = services;
	}

	/** What the link shows before the postcode; the workspace's name and the invoice number only. */
	async details(token: string, caller: Caller): Promise<InvoiceLinkDetails> {
		await enforceRateLimit(this.#services.limiter, `invoice-view:${caller.ip ?? 'unknown'}`, 60);
		const link = await this.#link(token);
		return inScope(this.#services.db, { tenantId: link.tenantId, userId: null }, async (tx) => {
			const row = await this.#linkRow(tx, link.sendId);
			return {
				tenantName: row.tenantName,
				number: row.number,
				kind: row.kind,
				level: row.level,
				expiresAt: link.expiresAt.toISOString(),
			};
		});
	}

	/**
	 * Opens the file behind a secure link once the postcode of the billing address matches. Five wrong postcodes
	 * end the link; the workspace then sends a new one. Each opening is counted on the send log.
	 */
	async open(token: string, postcode: string, caller: Caller): Promise<InvoiceLinkFile> {
		await enforceRateLimit(this.#services.limiter, `invoice-link:${caller.ip ?? 'unknown'}`, 20);
		const now = this.#services.now();
		const result = await this.#services.db.transaction().execute(async (tx) => {
			const link = await tx
				.selectFrom('auth.oneTimeTokens')
				.select(['id', 'tenantId', 'invoiceSendId', 'attempts', 'expiresAt', 'usedAt'])
				.where('tokenHash', '=', hashSecret(token))
				.where('purpose', '=', 'invoice_link')
				.forUpdate()
				.executeTakeFirst();
			if (!link || link.usedAt || link.expiresAt <= now || !link.tenantId || !link.invoiceSendId)
				throw new ApiError(404, 'error.ws.invoice_link_invalid');
			if (link.attempts >= linkAttempts) throw new ApiError(410, 'error.ws.invoice_link_locked');
			const tenantId = link.tenantId;
			const sendId = link.invoiceSendId;
			await setScope(tx, { tenantId, userId: null });
			const row = await this.#linkRow(tx, sendId);
			if (!samePostcode(postcode, row.postcode)) {
				// Counted in this transaction, which commits: the refusal is thrown after it.
				await tx
					.updateTable('auth.oneTimeTokens')
					.set({ attempts: link.attempts + 1 })
					.where('id', '=', link.id)
					.execute();
				return { ok: false as const, locked: link.attempts + 1 >= linkAttempts };
			}
			await tx
				.updateTable('invoiceSends')
				.set((eb) => ({ openedAt: eb.fn.coalesce('openedAt', eb.val(now)), openCount: eb('openCount', '+', 1) }))
				.where('id', '=', sendId)
				.execute();
			await audit(
				tx,
				{
					action: 'invoice.link_opened',
					actorId: null,
					tenantId,
					target: row.invoiceId,
					meta: { send: sendId },
				},
				caller,
			);
			return {
				ok: true as const,
				file: { name: row.fileName, url: await documentUrl(tx, this.#services, row.documentId) },
			};
		});
		if (result.ok) return result.file;
		throw new ApiError(400, result.locked ? 'error.ws.invoice_link_locked' : 'error.ws.invoice_link_postcode');
	}

	async #link(token: string) {
		const row = await findLink(this.#services.db, 'invoice_link', token, this.#services.now());
		if (!row?.tenantId || !row.invoiceSendId) throw new ApiError(404, 'error.ws.invoice_link_invalid');
		return {
			id: row.id,
			tenantId: row.tenantId,
			sendId: row.invoiceSendId,
			attempts: row.attempts,
			expiresAt: row.expiresAt,
		};
	}

	async #linkRow(tx: Tx, sendId: string) {
		const row = await tx
			.selectFrom('invoiceSends')
			.innerJoin('invoices', 'invoices.id', 'invoiceSends.invoiceId')
			.innerJoin('tenants', 'tenants.id', 'invoiceSends.tenantId')
			.innerJoin('documents', 'documents.id', 'invoiceSends.documentId')
			.select([
				'invoiceSends.invoiceId',
				'invoiceSends.kind',
				'invoiceSends.level',
				'invoiceSends.documentId',
				'invoices.number',
				'invoices.partyId',
				'tenants.name as tenantName',
				'documents.name as fileName',
			])
			.where('invoiceSends.id', '=', sendId)
			.executeTakeFirst();
		if (!row) throw new ApiError(404, 'error.ws.invoice_link_invalid');
		const aggregate = row.partyId ? await loadPartyAggregate(tx, row.partyId) : null;
		const billing = aggregate ? toContactable(aggregate, 'billing') : null;
		return {
			invoiceId: row.invoiceId,
			kind: row.kind,
			level: row.level,
			documentId: row.documentId,
			number: String(row.number),
			tenantName: row.tenantName,
			fileName: String(row.fileName),
			postcode: billing?.address?.zip ?? '',
		};
	}
}
