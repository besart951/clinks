import type { TenantId } from '@clinks/domain/ids';
import type { StarterRows } from '../data/starter-data.ts';

/** The starter set for a new tenant («Mit Beispieldaten starten»); loaded only when someone asks for it. */
export async function loadStarterRows(tenantId: TenantId): Promise<StarterRows> {
	return (await import('../demo/seed.ts')).demoRowsFor(tenantId);
}
