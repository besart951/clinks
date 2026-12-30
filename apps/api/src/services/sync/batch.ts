import type { SyncWriteRequest } from '@clinks/contracts/sync';
import type { Tx } from '@clinks/db/scope';
import { coreModules } from '@clinks/domain/modules';
import { roleGrants } from '@clinks/domain/permissions';
import type { RoleCheck } from '@clinks/domain/party-roles';
import { sql } from 'kysely';
import { forbidden } from '../../errors.ts';
import { enforceRateLimit, type RateLimit } from '../../rate-limit.ts';
import { activeRole, type MemberScope, type ActiveRole } from '../permissions.ts';
import type { PlanWrites } from '../spitex/plan-writes.ts';
import type { Caller } from '../context.ts';
import { batchReferences } from './batch-references.ts';
import { folderChanges } from '../documents/folder-changes.ts';

export type UploadMode = 'upload' | 'import';
type Scope = MemberScope & { timeZone: string };
export type CreatePlan = (scope: Scope, role: ActiveRole) => Pick<PlanWrites, 'check' | 'changing' | 'record'>;
export interface Batch {
	scope: Scope;
	caller: Caller;
	plan: ReturnType<CreatePlan>;
	roleCheck: RoleCheck;
	importing: boolean;
	references: ReturnType<typeof batchReferences>;
	verifyFolders: (() => Promise<void>) | undefined;
}

export async function openBatch(
	tx: Tx,
	actor: MemberScope,
	caller: Caller,
	mode: UploadMode,
	request: SyncWriteRequest,
	limiter: RateLimit,
	createPlan: CreatePlan,
): Promise<Batch> {
	const { tenantId, userId } = actor;
	const role = await activeRole(tx, tenantId, userId);
	if (!role) throw forbidden();
	if (mode === 'import') {
		if (!roleGrants(role, 'settings.manage')) throw forbidden();
		await enforceRateLimit(limiter, 'sync-import:' + tenantId + ':' + userId, 120);
		if (request.ops.some((op) => op.table === 'spitex_visit_needs'))
			await sql`select set_config('clinks.import_visit_snapshot','on',true)`.execute(tx);
	}
	const entitlements = await tx
		.selectFrom('tenants')
		.select(['enabledModules', 'timeZone'])
		.where('id', '=', tenantId)
		.executeTakeFirst();
	const modules = new Set([...coreModules, ...(entitlements?.enabledModules ?? [])]);

	const scope = { tenantId, userId, timeZone: entitlements?.timeZone ?? 'Europe/Zurich' };
	return {
		scope,
		caller,
		plan: createPlan(scope, role),
		verifyFolders: await folderChanges(
			tx,
			tenantId,
			request.ops.filter((op) => op.table === 'folders').map((op) => op.id),
		),
		roleCheck: { grants: (permission) => roleGrants(role, permission), booked: (module) => modules.has(module) },
		importing: mode === 'import',
		references: batchReferences(tx, scope, request, mode === 'import'),
	};
}

export async function finishBatch(tx: Tx, { references, plan, verifyFolders }: Batch) {
	await references.verify();
	await verifyFolders?.();
	await plan.record(tx);
}
