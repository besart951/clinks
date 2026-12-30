import { canMoveReportTask } from '@clinks/domain/report-tasks';
import { uploadToFields } from '@clinks/sync-schema/mapping';
import { boundToRecipient, tariffLineValid } from '@clinks/domain/physio-billing';
import type { Invoice, InvoiceLine } from '@clinks/domain/invoices';
import { writeValidationIssues } from '@clinks/contracts/forms/validation';
import { orderNoticeKey } from '@clinks/domain/order-notice';
import { workspaceSchemas } from '@clinks/contracts/workspace-schemas';
import type { SyncWriteRequest } from '@clinks/contracts/sync';
import type { SyncedTableName } from '@clinks/sync-schema/tables';
import type { ProductTranslationKey } from '@clinks/i18n-types';
import { ApiError, forbidden } from '../../errors.ts';
import type { PlanWrites } from '../spitex/plan-writes.ts';
import type { Fields } from './rows.ts';

type Operation = SyncWriteRequest['ops'][number];
export function enforceOperation(table: SyncedTableName, op: Operation['op']) {
	if ((table === 'physio_notes' || table === 'spitex_notes') && op !== 'PUT') throw forbidden();
}

export function decodeWrite(table: SyncedTableName, data: Operation['data']) {
	const { fields, unknown } = uploadToFields(table, data ?? {});
	if (unknown.length)
		throw new ApiError(400, 'error.validation', Object.fromEntries(unknown.map((name) => [name, 'error.validation'])));
	return fields;
}

export function enforceDelete(table: SyncedTableName, stored: Fields | null) {
	if (table === 'tasks' && stored?.reportVisitId) throw forbidden();
	if (table === 'campaigns') checkCampaignEditable(stored);
}

export function validate(table: SyncedTableName, record: Fields, before?: Fields) {
	const issues = writeValidationIssues(workspaceSchemas[table], record, before);
	if (!issues.length) return;
	const fields: { [field: string]: ProductTranslationKey } = {};
	for (const issue of issues) {
		const field = issue.path.join('.') || 'record';
		fields[field] ??= (
			issue.message.startsWith('error.') ? issue.message : 'error.validation'
		) as ProductTranslationKey;
	}
	throw new ApiError(400, 'error.validation', fields);
}

export type Change = { stored: Fields | null; fields: Fields; merged: Fields };
type Rule = (change: Change, userId: string) => void;

export function checkCampaignEditable(stored: Fields | null) {
	if (stored && !['draft', 'review'].includes(String(stored.status))) throw forbidden();
}

/** Rules for a validated, merged row. Common author and plan checks always run first. */
const rules: Partial<Record<SyncedTableName, Rule>> = {
	documents({ fields, stored }, userId) {
		if (fields.uploadedBy !== undefined && fields.uploadedBy !== (stored?.uploadedBy ?? userId)) throw forbidden();
	},
	campaigns({ stored }) {
		checkCampaignEditable(stored);
	},
	mails({ merged, stored }) {
		// Only the send action can move a message to Sent.
		if (merged.folder === 'sent' && stored?.folder !== 'sent') throw forbidden();
	},
	notifications({ stored, fields, merged }) {
		if (stored && Object.keys(fields).some((key) => key !== 'read' && fields[key] !== stored[key])) throw forbidden();
		// Only the tenant review can create a renewal notice.
		if (!stored && workspaceSchemas.notifications.parse(merged).message.key === orderNoticeKey) throw forbidden();
	},
	invoices({ stored, merged }) {
		if (
			stored &&
			stored.partyId !== merged.partyId &&
			boundToRecipient(stored as Pick<Invoice, 'appointmentIds' | 'physioCase' | 'lines'>)
		)
			throw new ApiError(400, 'error.ws.invoice.recipient_mismatch');
		if (Array.isArray(merged.lines) && !(merged.lines as InvoiceLine[]).every(tariffLineValid))
			throw new ApiError(400, 'error.ws.physio.line_amount', { lines: 'error.ws.physio.line_amount' });
	},
};
export function enforceWriteInvariants(
	scope: { userId: string; plan: Pick<PlanWrites, 'check'> },
	table: SyncedTableName,
	op: SyncWriteRequest['ops'][number]['op'],
	change: Change,
): 'apply' | 'skip' {
	const { stored, fields, merged } = change;
	if ((table === 'physio_notes' || table === 'spitex_notes') && stored) {
		if (Object.entries(fields).some(([key, value]) => stored[key] !== value)) throw forbidden();
		return 'skip';
	}

	if (table === 'tasks' && stored?.reportVisitId) {
		if (
			op !== 'PATCH' ||
			stored.reportRecipientId !== scope.userId ||
			!canMoveReportTask(String(stored.status), String(merged.status), Object.keys(fields))
		)
			throw forbidden();
	}
	scope.plan.check(table, op, stored, merged);
	// Putting a release that exists changes nothing.
	if (table === 'spitex_week_releases' && stored) return 'skip';
	if (
		(table.endsWith('_comments') || table.endsWith('_notes')) &&
		fields.authorId !== undefined &&
		fields.authorId !== (stored?.authorId ?? scope.userId)
	)
		throw forbidden();
	rules[table]?.(change, scope.userId);
	return 'apply';
}
