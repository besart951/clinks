import type { Tx } from '@clinks/db/scope';
import type { SyncedTableName } from '@clinks/sync-schema/tables';
import type { RoleCheck } from '@clinks/domain/party-roles';
import type { MemberScope } from '../permissions.ts';
import type { PlanWrites } from '../spitex/plan-writes.ts';
import type { Change } from './validation.ts';
import type { Fields } from './rows.ts';

export type WriteScope = MemberScope & {
	plan: Pick<PlanWrites, 'check' | 'changing'>;
	roleCheck: RoleCheck;
};

export type PersistContext = {
	tx: Tx;
	scope: WriteScope;
	id: string;
	importing: boolean;
};

export interface RowHooks {
	/** Most patches only need to resolve references sent by the device. */
	references?(change: Change): Fields;
	/** Both stages execute inside the upload's transaction, after references have been checked or deferred. */
	prepare?(
		context: PersistContext,
		change: Change,
	): Promise<void | {
		values?: Fields;
		afterSave?: () => Promise<unknown>;
	}>;
	removed?(context: PersistContext, before: Fields): Promise<void>;
}

export type TableHooks = Partial<Record<SyncedTableName, RowHooks>>;
