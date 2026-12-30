import type { TenantId, UserId } from '@clinks/domain/ids';
import type { StorageSettings, StorageSettingsView } from '@clinks/domain/storage';
import type { AccountSnapshot } from '../account.ts';
import type { MockDocumentShare, MockInvoiceSend, MockNewsletterRequest, WorkspaceCache } from '../database.ts';

/** The account as the cache holds it: the person and the workspaces they are active in. `null` when unknown. */
export function accountSnapshot(db: Pick<WorkspaceCache, 'table'>, userId: UserId): AccountSnapshot | null {
	const user = db.table('users').find((row) => row.id === userId);
	if (!user) return null;
	const memberships = db.table('memberships').filter((row) => row.userId === userId && row.status === 'active');
	const tenantIds = new Set(memberships.map((row) => row.tenantId));
	return {
		user,
		memberships,
		tenants: db.table('tenants').filter((row) => tenantIds.has(row.id)),
		roles: db.table('roles').filter((row) => tenantIds.has(row.tenantId)),
	};
}

/** Storage settings as they leave the backend: the secret stays, only its last characters show. */
export function storageView({ secretAccessKey, ...rest }: StorageSettings): StorageSettingsView {
	return { ...rest, secretHint: secretAccessKey ? secretAccessKey.slice(-4) : null };
}

/** Every cached row of one workspace for its data export, without the secrets that open something. */
export function exportTenantRows(
	db: Pick<WorkspaceCache, 'export'>,
	tenantId: TenantId,
): { [table: string]: unknown[] } {
	const snapshot = db.export();
	const result: { [table: string]: unknown[] } = {};
	for (const [name, rows] of Object.entries(snapshot)) {
		const owned = (rows as { tenantId?: string }[]).filter((row) => row.tenantId === tenantId);
		if (owned.length > 0) result[name] = owned;
	}
	result.tenant = snapshot.tenants.filter((row) => row.id === tenantId);
	// Link tokens give access to an invoice; they stay with the recipient.
	if (result.invoiceSends)
		result.invoiceSends = (result.invoiceSends as MockInvoiceSend[]).map(
			({ token: _token, attempts: _attempts, ...send }) => send,
		);
	// A sign-up's confirmation token is the person's, like an invoice link.
	if (result.newsletterRequests)
		result.newsletterRequests = (result.newsletterRequests as MockNewsletterRequest[]).map(
			({ token: _token, ...request }) => request,
		);
	// A share's token opens the file for anyone who has it.
	if (result.documentShares)
		result.documentShares = (result.documentShares as MockDocumentShare[]).map(({ token: _token, ...share }) => share);
	// Access keys stay out of exports.
	if (result.storageSettings) result.storageSettings = (result.storageSettings as StorageSettings[]).map(storageView);
	return result;
}
