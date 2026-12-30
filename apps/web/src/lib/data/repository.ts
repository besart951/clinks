import type { CallerIdentity } from './session-scope.ts';
import { writeValidationIssues } from '@clinks/contracts/forms/validation';
import type { ZodType } from 'zod';
import { newId, type TenantId } from '@clinks/domain/ids';
import type { AuditEntry } from '@clinks/domain/activity';
import type { ModuleKey, Permission } from '@clinks/domain/modules';
import type { TenantOwned } from '@clinks/domain/records';
import type { Draft } from '@clinks/contracts/repository';
import { stamp, type TableName, type Tables, type WorkspaceCache } from './database.ts';
import { ApiError } from './api-error.ts';

export type TenantTable = {
	[Name in TableName]: Tables[Name] extends TenantOwned ? Name : never;
}[TableName];

export type Row<Name extends TableName> = Tables[Name];

/** Who is calling, for the client's checks; the API derives the same from the session cookie. */
export interface RequestContext extends CallerIdentity {
	can(permission: Permission | null): boolean;
	/** Whether the caller's workspace has the module booked. */
	booked(module: ModuleKey): boolean;
	localize(key: string): string;
}

/** Localizes the first issue per field of a failed schema check. */
export function validationError(
	schema: ZodType,
	value: unknown,
	localize: (key: string) => string,
	before?: object,
): ApiError | null {
	const issues = writeValidationIssues(schema, value, before);
	if (!issues.length) return null;
	const fields: { [field: string]: string } = {};
	for (const issue of issues) {
		const field = issue.path.join('.') || '_';
		fields[field] ??= localize(issue.message.startsWith('error.') ? issue.message : 'error.validation');
	}
	return new ApiError('validation', localize('error.validation'), fields);
}

/** Writes an audit entry into the local cache, as the server does for its own writes. */
export function appendAudit(
	db: Pick<WorkspaceCache, 'table'>,
	entry: Draft<AuditEntry> & { tenantId: TenantId; mergedId?: string },
) {
	db.table('audit').push(stamp<AuditEntry>({ ...entry, id: newId() }));
}
