import { missingTariffCase } from '@clinks/domain/physio-billing';
import type { Invoice } from '@clinks/domain/invoices';
import { ApiError } from '../../errors.ts';
import type { InvoiceArchiver } from '../finance/invoice-archive.ts';
import { invoiceFromRow } from '../finance/invoice-rows.ts';
import { assertPhysioIssuable } from '../finance/physio-billing.ts';
import { checkInvoiceAppointments, checkVisitInvoiceLink } from '../finance/visit-billing.ts';
import type { RowHooks, PersistContext } from './row-hooks.ts';
import type { Change } from './validation.ts';

function editable({ stored }: Change) {
	return !stored || stored.status === 'draft' || stored.status === 'cancelled';
}

/** A patch can change just the recipient or the case. Validate both sides of the resulting invoice. */
export function invoiceHooks(archive: Pick<InvoiceArchiver, 'issue'>): RowHooks {
	return {
		references: (change) => (editable(change) ? change.merged : change.fields),
		async prepare({ tx, scope, id, importing }, change) {
			const { stored, merged } = change;
			if (editable(change)) {
				if (missingTariffCase(merged as Pick<Invoice, 'kind' | 'lines' | 'physioCase'>))
					throw new ApiError(400, 'error.ws.physio.case_required');
				if (!importing) await checkInvoiceAppointments(tx, merged, { check: scope.roleCheck, id });
			}
			if ((stored?.status ?? 'draft') !== 'draft' || merged.status === 'draft') return;
			return {
				async afterSave() {
					// Use the invoice number assigned by PostgreSQL. A failed archive rolls back issuance.
					const row = await tx.selectFrom('invoices').selectAll().where('id', '=', id).executeTakeFirstOrThrow();
					await assertPhysioIssuable(tx, scope.tenantId, invoiceFromRow(row));
					await archive.issue(tx, scope, id);
				},
			};
		},
	};
}

export async function checkVisitBilling({ tx, scope, id, importing }: PersistContext, { merged, stored }: Change) {
	if (importing || merged.kind !== 'spitex' || merged.billedInvoiceId === stored?.billedInvoiceId) return;
	if (merged.billedInvoiceId || stored?.billedInvoiceId) await checkVisitInvoiceLink(tx, scope.roleCheck, id, merged);
}
