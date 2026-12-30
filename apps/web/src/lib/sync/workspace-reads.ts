import type { TenantId } from '@clinks/domain/ids';
import type { Permission } from '@clinks/domain/modules';
import { rowToRecord, type SqliteRow } from '@clinks/sync-schema/mapping';
import { syncedTableNames, syncedTables } from '@clinks/sync-schema/tables';
import { ApiError } from '../data/api-error.ts';
import type { RequestContext } from '../data/repository.ts';
import type { Person } from '../data/workspace-tables.ts';
import { workspaceTable } from '../data/workspace-tables.ts';
import { activityRows } from './activity.ts';
import type { ActiveScope, SqlReader } from './store.ts';

export function teamRows(db: SqlReader, tenantId: TenantId) {
	return db.getAll<Person>(
		`
			SELECT u.id, u.first_name AS firstName, u.last_name AS lastName, u.first_name || ' ' || u.last_name AS name, u.email, u.avatar_color AS avatarColor,
				NULL AS avatarDataUrl, m.job_title AS jobTitle
			FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.tenant_id = ?`,
		[tenantId],
	);
}
/** The export and its optional activity log must describe the same local revision. */
export async function exportModules(
	tx: SqlReader,
	scope: ActiveScope,
	context: Pick<RequestContext, 'can' | 'localize'>,
) {
	const { tenantId, actorId } = scope;
	const permissions = new Set<Permission | null>();
	const result: Record<string, unknown[]> = {};
	for (const table of syncedTableNames) {
		scope.check();
		const permission = syncedTables[table].read;
		if (!context.can(permission)) continue;
		permissions.add(permission);
		const personal = table === 'notifications';
		const rows = await tx.getAll<SqliteRow>(
			`SELECT * FROM ${table} WHERE tenant_id = ?${personal ? ' AND user_id = ?' : ''}`,
			personal ? [tenantId, actorId] : [tenantId],
		);
		const records = (result[workspaceTable(table)] ??= []);
		for (const row of rows) records.push(rowToRecord(table, row));
	}

	if (context.can('audit.read')) {
		permissions.add('audit.read');
		result.audit = await activityRows(tx, tenantId);
	}
	for (const permission of permissions) {
		if (!context.can(permission)) throw new ApiError('unauthorized', context.localize('error.unauthorized'));
	}
	return result;
}
