import { facetKeys, type FacetKey } from '@clinks/domain/party-facets';
import type { SyncedTableName } from '@clinks/sync-schema/tables';

export const facetTables = {
	client: 'client_facets',
	patient: 'patient_facets',
	employee: 'employee_facets',
	finance: 'finance_facets',
	referrer: 'referrer_facets',
} as const satisfies Record<FacetKey, SyncedTableName>;

const byTable = new Map<SyncedTableName, FacetKey>(facetKeys.map((key) => [facetTables[key], key]));
export function facetForTable(table: SyncedTableName) {
	return byTable.get(table);
}
