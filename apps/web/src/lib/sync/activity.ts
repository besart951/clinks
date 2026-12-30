import type { AuditEntry, AuditTargetKind } from '@clinks/domain/activity';
import type { TenantId, UserId } from '@clinks/domain/ids';
import type { SqlReader } from './store.ts';

export async function activityRows(
	db: SqlReader,
	tenantId: TenantId,
	where: (entry: AuditEntry) => boolean = () => true,
) {
	const rows = await db.getAll<{
		id: AuditEntry['id'];
		actor_id: UserId;
		action: string;
		target: string;
		created_at: string;
	}>('SELECT * FROM audit WHERE tenant_id = ?', [tenantId]);
	// Entries about a contact name it: «hat die Akte von Anna Muster geöffnet» says more than an id.
	const names = new Map(
		(
			await db.getAll<{ id: string; display_name: string }>(
				'SELECT id, display_name FROM parties WHERE tenant_id = ?',
				[tenantId],
			)
		).map((party) => [party.id, party.display_name]),
	);
	return rows
		.map((row): AuditEntry => {
			const kind = row.action.split('.')[0] as AuditTargetKind;
			return {
				id: row.id,
				tenantId,
				actorId: row.actor_id,
				action: row.action,
				createdAt: row.created_at,
				updatedAt: row.created_at,
				revision: 1,
				target: {
					kind,
					id: row.target || tenantId,
					label: (kind === 'party' && names.get(row.target)) || row.target,
				},
			};
		})
		.filter(where);
}
