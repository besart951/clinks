import type { SyncWriteRequest } from '@clinks/contracts/sync';
import type { Tx } from '@clinks/db/scope';
import type { RoleCheck } from '@clinks/domain/party-roles';
import { canSetFacet } from '@clinks/domain/party-facets';
import { uploadToFields } from '@clinks/sync-schema/mapping';
import { isSyncedTable, syncedTables, type SyncedTableName } from '@clinks/sync-schema/tables';
import { ApiError, forbidden } from '../../errors.ts';
import { moduleAllows } from '@clinks/domain/modules';
import { facetForTable } from '../parties/facets.ts';
import { assertMayRemoveParty } from '../parties/guard.ts';
import { requestVacation } from '../time/vacations.ts';
import { reserveStaff } from '../staff-lock.ts';
import { careWrite, type CareTable } from '../spitex/care-services.ts';
import { careRecordWrite } from '../spitex/care-record.ts';
import { workTimeWrite, type TimeTable } from './work-time.ts';
import { storedAndMerged, type ReadRow } from './rows.ts';
import { partyRoleWrite, partyLinkWrite } from './parties.ts';
import { labelCatalogWrite } from './labels.ts';
import { checkPlannable } from './planning.ts';
import type { Batch } from './batch.ts';

export type Operation = SyncWriteRequest['ops'][number];

export function authorizedTable(op: Operation, tenantId: string, check: RoleCheck): SyncedTableName {
	if (!isSyncedTable(op.table)) throw new ApiError(400, 'error.validation', { table: 'error.ws.not_found' });
	const table = op.table;
	const permission = syncedTables[table].write;
	if ((permission && !check.grants(permission)) || !moduleAllows(permission, (module) => check.booked(module)))
		throw forbidden();
	if (op.data?.tenant_id !== undefined && op.data.tenant_id !== tenantId) throw forbidden();
	const facet = facetForTable(table);
	if (facet && !canSetFacet(facet, check)) throw forbidden();
	return table;
}

type Preparation = void | 'skip' | { op?: Operation; afterWrite?: () => Promise<unknown> };
type Context = Pick<Batch, 'scope' | 'caller' | 'roleCheck'> & {
	tx: Tx;
	current: ReadRow;
	importing: boolean;
	now: () => Date;
};
type Policy<T extends SyncedTableName> = (ctx: Context, op: Operation, table: T) => Promise<Preparation>;

const vacation: Policy<'vacation_requests'> = async ({ tx, scope, caller, importing }, op, table) => {
	if (op.op !== 'PUT' || importing) throw forbidden();
	const { fields, unknown } = uploadToFields(table, op.data ?? {});
	if (unknown.length || (op.data?.status && op.data.status !== 'pending')) throw forbidden();
	await requestVacation(tx, { tenantId: scope.tenantId, userId: scope.userId }, op.id, fields, caller);
	return 'skip';
};

const workTime: Policy<TimeTable> = async ({ tx, current, scope: { tenantId, userId }, roleCheck, now }, op, table) => {
	const target =
		table === 'work_time_weeks'
			? await tx.selectFrom('work_time_weeks').select('userId').where('id', '=', op.id).executeTakeFirst()
			: null;
	await reserveStaff(tx, tenantId, [target?.userId ?? userId]);
	if (
		(await workTimeWrite(
			tx,
			table,
			op,
			{ userId, canApprove: roleCheck.grants('time.approve') },
			await storedAndMerged(current, table, op),
		)) === 'approve'
	) {
		return {
			afterWrite: () =>
				tx
					.updateTable('work_time_weeks')
					.set({ decidedBy: userId, decidedAt: now() })
					.where('id', '=', op.id)
					.execute(),
		};
	}
};

const care: Policy<CareTable> = async ({ tx, current, scope, roleCheck, now }, op, table) => {
	const decision = await careWrite(tx, table, op, roleCheck, scope, await storedAndMerged(current, table, op));
	if (decision === 'outside') return { op: { ...op, data: { ...op.data, outside_order: true } } };
	if (decision === 'decide')
		return {
			afterWrite: () =>
				tx
					.updateTable('care_months')
					.set({ releasedBy: scope.userId, releasedAt: now() })
					.where('id', '=', op.id)
					.execute(),
		};
};

const record: Policy<'vital_signs' | 'wound_entries'> = async ({ tx, current, scope, roleCheck }, op, table) => {
	const { stored, merged } = await storedAndMerged(current, table, op);
	await careRecordWrite(
		tx,
		table,
		{ check: roleCheck, userId: scope.userId },
		{ stored, merged: op.op === 'DELETE' ? null : merged },
	);
};

const planning: Policy<'appointments' | 'spitex_visit_needs'> = async ({ tx, current, importing }, op, table) => {
	if (!importing && op.op !== 'DELETE') await checkPlannable(tx, table, await storedAndMerged(current, table, op));
};
const labels: Policy<'contact_label_groups' | 'contact_labels'> = async ({ tx, current, roleCheck }, op, table) => {
	await labelCatalogWrite(tx, table, op, roleCheck, (await current())?.stored);
};

/** Rules run after table access checks, before generic row validation and persistence. */
const policies: { [T in SyncedTableName]?: Policy<T> } = {
	parties: async ({ tx, scope, roleCheck }, op) => {
		if (op.op === 'DELETE')
			await assertMayRemoveParty(tx, { tenantId: scope.tenantId, userId: scope.userId }, op.id, roleCheck);
	},
	party_roles: async ({ tx, current, roleCheck }, op) => {
		if ((await partyRoleWrite(tx, op, roleCheck, (await current())?.stored)) === 'skip') return 'skip';
	},
	party_links: async ({ current, roleCheck }, op) => {
		partyLinkWrite(op, roleCheck, (await current())?.stored);
	},
	contact_label_groups: labels,
	contact_labels: labels,
	appointments: planning,
	spitex_visit_needs: planning,
	vacation_requests: vacation,
	work_time_days: workTime,
	work_time_blocks: workTime,
	work_time_weeks: workTime,
	care_months: care,
	visit_services: care,
	care_orders: care,
	vital_signs: record,
	wound_entries: record,
};

export function prepareOperation<T extends SyncedTableName>(context: Context, op: Operation, table: T) {
	return policies[table]?.(context, op, table);
}
