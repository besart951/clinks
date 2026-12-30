import type { Tx } from '@clinks/db/scope';
import type { InvoiceSend } from '@clinks/domain/invoices';
import { ApiError } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import type { Services } from '../context.ts';
import { documentUrl } from '../documents/read.ts';
import { withPermission } from '../permissions.ts';
import type { InferResult } from 'kysely';

function history(tx: Tx) {
	return tx
		.selectFrom('invoiceSends')
		.leftJoin('users', 'users.id', 'invoiceSends.sentBy')
		.leftJoin('mailOutbox', 'mailOutbox.id', 'invoiceSends.outboxId')
		.selectAll('invoiceSends')
		.select(['users.firstName', 'users.lastName', 'users.email', 'mailOutbox.status as delivery']);
}

function sendView(row: InferResult<ReturnType<typeof history>>[number]): InvoiceSend {
	return {
		id: row.id as InvoiceSend['id'],
		tenantId: row.tenantId as InvoiceSend['tenantId'],
		invoiceId: row.invoiceId as InvoiceSend['invoiceId'],
		kind: row.kind,
		level: row.level,
		documentId: row.documentId as InvoiceSend['documentId'],
		recipient: row.recipient,
		method: row.method,
		sentAt: row.sentAt.toISOString(),
		sentBy: `${row.firstName ?? ''} ${row.lastName ?? ''}`.trim() || (row.email ?? ''),
		linkExpiresAt: row.linkExpiresAt?.toISOString() ?? null,
		openedAt: row.openedAt?.toISOString() ?? null,
		openCount: row.openCount,
		// Sent before the outbox existed: delivered directly.
		delivery: row.delivery ?? 'sent',
	};
}

export async function oneSend(tx: Tx, id: string) {
	const row = await history(tx).where('invoiceSends.id', '=', id).executeTakeFirstOrThrow();
	return sendView(row);
}

export function invoiceQueries(services: Pick<Services, 'db' | 'stores'>) {
	/** Where the archived PDF/A of an issued invoice can be downloaded; for anyone who may read finance. */
	function pdf(claims: AccessClaims, invoiceId: string) {
		return withPermission(services.db, claims, 'finance.read', async (tx) => {
			const invoice = await tx
				.selectFrom('invoices')
				.select('documentId')
				.where('id', '=', invoiceId)
				.executeTakeFirst();
			if (!invoice?.documentId) throw new ApiError(404, 'error.ws.not_found');
			return { url: await documentUrl(tx, services, invoice.documentId) };
		});
	}

	function sends(claims: AccessClaims, invoiceId: string) {
		return withPermission(services.db, claims, 'finance.read', async (tx) => {
			const rows = await history(tx)
				.where('invoiceSends.invoiceId', '=', invoiceId)
				.orderBy('invoiceSends.sentAt', 'desc')
				.orderBy('invoiceSends.id', 'desc')
				.execute();
			return rows.map(sendView);
		});
	}
	return { pdf, sends };
}
