import type { Invoice } from '@clinks/domain/invoices';
import { asTenantSystem, type Tx } from '@clinks/db/scope';
import { syncedTables, type Column, type SyncedTableName } from '@clinks/sync-schema/tables';
import { z } from 'zod';
import { ApiError } from '../../errors.ts';
import { checkVisit } from '../spitex/care-record.ts';
import type { Fields } from './rows.ts';

/** A reference must point into the same tenant; foreign keys alone would accept another tenant's id. */
export async function checkReferences(
	tx: Tx,
	scope: { tenantId: string; userId: string },
	table: SyncedTableName,
	fields: Fields,
) {
	const targets = { party: 'parties', invoice: 'invoices', task: 'tasks', expense: 'expenses' } as const;
	type Target = keyof typeof targets;
	type Reference = NonNullable<Column['references']> | 'tasks' | 'expenses';
	const references = new Map<Reference, Set<string>>();
	function add(target: Reference, value: unknown) {
		if (value == null) return;
		if (!z.uuid().safeParse(value).success) throw new ApiError(400, 'error.validation');
		const ids = references.get(target) ?? new Set<string>();
		ids.add(value as string);
		references.set(target, ids);
	}
	for (const column of syncedTables[table].columns as readonly Column[])
		if (column.references) add(column.references, fields[column.field]);
	for (const id of (fields.appointmentIds ?? []) as string[]) add('appointments', id);
	for (const id of (fields.assigneeIds ?? fields.mentions ?? []) as string[]) add('users', id);
	const links = (fields.targets ?? (fields.target ? [fields.target] : [])) as { kind: Target; id: string }[];
	for (const link of links) add(targets[link.kind], link.id);
	if (references.size === 0) return;
	// Personal reminders cannot be published as a shared comment or file target.
	const taskIds = references.get('tasks');
	if (taskIds) {
		const visible = await tx
			.selectFrom('tasks')
			.select('id')
			.where('id', 'in', [...taskIds])
			.where('reportVisitId', 'is', null)
			.execute();
		if (visible.length !== taskIds.size)
			throw new ApiError(400, 'error.validation', { reference: 'error.ws.not_found' });
	}
	await asTenantSystem(tx, scope, async () => {
		if (table === 'invoices' && fields.partyId) {
			const id = (fields.physioCase as Invoice['physioCase'])?.prescriptionId;
			if (
				id &&
				!(await tx
					.selectFrom('prescriptions')
					.select('id')
					.where('id', '=', id)
					.where('partyId', '=', String(fields.partyId))
					.executeTakeFirst())
			)
				throw new ApiError(400, 'error.ws.invoice.recipient_mismatch');
		}
		// The appointment FK alone cannot distinguish another client's visit or a Physio appointment.
		if (table === 'spitex_notes' && fields.appointmentId != null)
			await checkVisit(tx, fields, { planner: true, userId: scope.userId });
		for (const [target, ids] of references) {
			const rows =
				target === 'users'
					? await tx
							.selectFrom('memberships')
							.select('userId')
							.where('tenantId', '=', scope.tenantId)
							.where('status', '=', 'active')
							.where('userId', 'in', [...ids])
							.execute()
					: await tx
							.selectFrom(target)
							.select('id')
							.where('id', 'in', [...ids])
							.execute();
			if (rows.length !== ids.size) throw new ApiError(400, 'error.validation', { reference: 'error.ws.not_found' });
		}
	});
}
