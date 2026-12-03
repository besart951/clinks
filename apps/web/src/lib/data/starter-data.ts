import type { TenantId } from '@clinks/domain/ids';
import type { Snapshot, TableName } from './database.ts';

/** The tables of the starter set a new tenant can begin with, in the order their references need. */
export const starterTableNames = [
	'parties',
	'partyPeople',
	'partyContactPoints',
	'partyAddresses',
	'appointments',
	'tasks',
] as const satisfies readonly TableName[];
export type StarterRows = Pick<Snapshot, (typeof starterTableNames)[number]>;

/** The starter set for a new tenant («Mit Beispieldaten starten»); loaded only when someone asks for it. */
export async function loadStarterRows(tenantId: TenantId): Promise<StarterRows> {
	return (await import('../demo/seed.ts')).demoRowsFor(tenantId);
}
