import { currentCaller, sameCaller } from './session-scope.ts';
import { serverFields, type Patch } from '@clinks/contracts/repository';
import { moduleAllows, type Permission } from '@clinks/domain/modules';
import type { TenantOwned } from '@clinks/domain/records';
import type { ZodType } from 'zod';
import { ApiError } from './api-error.ts';
import { validationError, type RequestContext } from './repository.ts';

export type RepositoryContext = Pick<
	RequestContext,
	'tenantId' | 'actorId' | 'scopeVersion' | 'can' | 'booked' | 'localize'
>;
export function permits(context: Pick<RequestContext, 'can' | 'booked'>, permission: Permission | null) {
	return context.can(permission) && moduleAllows(permission, (module) => context.booked(module));
}

export type AccessRequirement = Permission | null | readonly [Permission, ...Permission[]];

/** A local read or write belongs to the caller that started it, even when SQLite has to wait for another transaction. */
export function repositoryScope(context: RepositoryContext, permission: AccessRequirement) {
	const allowed = () =>
		typeof permission === 'string' || permission === null
			? permits(context, permission)
			: permission.every((right) => permits(context, right));
	const original = currentCaller(context);
	const { tenantId, actorId } = original;
	const denied = () => new ApiError('unauthorized', context.localize('error.unauthorized'));
	if (!tenantId || !actorId || !allowed()) throw denied();
	return {
		tenantId,
		actorId,
		check() {
			if (!sameCaller(context, original) || !allowed()) throw denied();
		},
	};
}

export interface RecordPolicy<Row> {
	read: Permission | null;
	write: Permission | null;
	schema?: ZodType;
	visible?: (row: Row) => boolean;
}

/** Runtime callers can supply a wider object than Patch. Only client-owned fields reach SQLite and the demo. */
export function editableFields<Row extends TenantOwned>(patch: Patch<Row>): Patch<Row> {
	const fields = { ...patch };
	for (const key of serverFields) Reflect.deleteProperty(fields, key);
	return fields;
}

export function revisionConflict(context: Pick<RepositoryContext, 'localize'>) {
	return new ApiError('conflict', context.localize('error.conflict'));
}

export function requireVisible<Row>(
	context: RepositoryContext,
	policy: RecordPolicy<Row>,
	row: Row | null | undefined,
): Row {
	if (!row || policy.visible?.(row) === false) throw new ApiError('not_found', context.localize('error.ws.not_found'));
	return row;
}

export function validateRecord(
	context: RepositoryContext,
	schema: ZodType | undefined,
	value: unknown,
	before?: object,
) {
	if (!schema) return;
	const error = validationError(schema, value, (key) => context.localize(key), before);
	if (error) throw error;
}

export function revise<Row extends TenantOwned>(
	context: RepositoryContext,
	policy: RecordPolicy<Row>,
	current: Row,
	revision: number,
	patch: Patch<Row>,
) {
	if (current.revision !== revision) throw revisionConflict(context);
	const fields = editableFields<Row>(patch);
	const changes = { ...fields, revision: revision + 1, updatedAt: new Date().toISOString() };
	const next = { ...current, ...changes };
	validateRecord(context, policy.schema, next, current);
	return { next, changes, fields };
}
