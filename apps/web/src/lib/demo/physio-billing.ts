import {
	blocksIssuing,
	boundToRecipient,
	checkPhysioInvoice,
	missingTariffCase,
	physioCheckInput,
	tariffLineValid,
} from '@clinks/domain/physio-billing';
import type { PartyId, TenantId } from '@clinks/domain/ids';
import type { Invoice } from '@clinks/domain/invoices';
import { ApiError } from '../data/api-error.ts';
import type { WorkspaceCache } from '../data/database.ts';
import { buildPartyAggregateFromCache } from '../data/parties.ts';
import { physioBillingFrom } from '../data/physio-billing.ts';
import type { RequestContext } from '../data/repository.ts';

/**
 * The demo's stand-in for the API's physio billing rules (sync.ts, physio-billing.ts): tariff lines are
 * recomputed, and an invoice with errors in its check is not issued.
 */
export function checkPhysioInvoiceWrite(
	db: WorkspaceCache,
	context: RequestContext,
	before: Invoice | null,
	after: Invoice,
) {
	const fail = (
		key:
			| 'error.ws.physio.line_amount'
			| 'error.ws.physio.issue_blocked'
			| 'error.ws.invoice.recipient_mismatch'
			| 'error.ws.physio.case_required',
	) => new ApiError('validation', context.localize(key), {}, key);
	if (!after.lines.every(tariffLineValid)) throw fail('error.ws.physio.line_amount');
	if (before && before.partyId !== after.partyId && boundToRecipient(before))
		throw fail('error.ws.invoice.recipient_mismatch');
	if (!before || before.status === 'draft' || before.status === 'cancelled') {
		if (missingTariffCase(after)) throw fail('error.ws.physio.case_required');
		const prescription = after.physioCase?.prescriptionId;
		if (
			prescription &&
			!db
				.table('prescriptions')
				.some((row) => row.id === prescription && row.tenantId === after.tenantId && row.partyId === after.partyId)
		)
			throw fail('error.ws.invoice.recipient_mismatch');
		if (
			after.appointmentIds.length &&
			db
				.table('appointments')
				.some(
					(row) =>
						row.tenantId === after.tenantId &&
						row.kind === 'physio' &&
						after.appointmentIds.includes(row.id) &&
						row.partyId !== after.partyId,
				)
		)
			throw fail('error.ws.invoice.recipient_mismatch');
	}
	const issuing = (before?.status ?? 'draft') === 'draft' && after.status !== 'draft';
	if (!issuing || !after.physioCase) return;
	const data = demoPhysioBilling(db, after);
	if (data && blocksIssuing(checkPhysioInvoice(physioCheckInput(data)))) throw fail('error.ws.physio.issue_blocked');
}

/** The billing data of a physio invoice from the demo's tables, as the API loads it. */
export function demoPhysioBilling(db: WorkspaceCache, invoice: Invoice) {
	const tenantId = invoice.tenantId as TenantId;
	const own = <Row extends { tenantId: string }>(rows: Row[]) => rows.filter((row) => row.tenantId === tenantId);
	const tenant = db.table('tenants').find((row) => row.id === tenantId);
	if (!tenant || !invoice.physioCase) return null;
	const insurerId = own(db.table('partyLinks')).find(
		(link) => link.partyId === invoice.partyId && link.kind === 'insurer',
	)?.linkedPartyId as PartyId | undefined;
	return physioBillingFrom({
		invoice,
		tenant,
		settings: own(db.table('physioTariffSettings'))[0],
		employees: own(db.table('employeeFacets')),
		people: db.table('users').map((user) => ({ id: user.id, name: `${user.firstName} ${user.lastName}` })),
		patient: buildPartyAggregateFromCache(db, tenantId, invoice.partyId),
		insurer: insurerId ? buildPartyAggregateFromCache(db, tenantId, insurerId) : null,
		prescription: own(db.table('prescriptions')).find((row) => row.id === invoice.physioCase?.prescriptionId) ?? null,
		invoices: own(db.table('invoices')),
	});
}
