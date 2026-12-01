import { writeValidationIssues } from '@clinks/contracts/schemas';
import type { ZodType } from 'zod';
import { newId, type TenantId, type UserId } from '@clinks/domain/ids';
import type { AuditEntry, AuditTargetKind, ModuleKey, Permission, TenantOwned } from '@clinks/domain/types';
import type { Draft, Patch, Repository } from '@clinks/contracts/repository';
import { MockApiError, stamp, type WorkspaceCache, type TableName, type Tables } from './database.ts';

export type TenantTable = {
	[Name in TableName]: Tables[Name] extends TenantOwned ? Name : never;
}[TableName];

export type Row<Name extends TableName> = Tables[Name];

/** What the mock server knows about the caller; the real API derives the same from the session cookie. */
export interface RequestContext {
	tenantId(): TenantId | null;
	actorId(): UserId | null;
	can(permission: Permission | null): boolean;
	/** Whether the caller's workspace has the module booked. */
	booked(module: ModuleKey): boolean;
	localize(key: string): string;
}

export interface RepositoryConfig<T> {
	table: TenantTable;
	read: Permission | null;
	write: Permission | null;
	schema?: ZodType;
	visible?: (row: T) => boolean;
	/** A write check per row on top of `write`, like the real API's (e.g. a contact role's own write right). */
	allows?: (row: T) => boolean;
	/** A business rule the API checks before writing; throws its `MockApiError` (e.g. a paused client's visit). */
	check?: (before: T | null, after: T) => void;
	/** The error a removal is refused with: others still need the record, or the caller may not remove all of it. */
	keeps?: (row: T) => MockApiError | null;
	audit?: { kind: AuditTargetKind; label(record: T): string };
	/**
	 * Runs inside the write, like a trigger on the real server: `before` is `null` for a new record, `after`
	 * for a removed one. `touches` names the other tables it writes to.
	 */
	after?: {
		run(before: T | null, after: T | null): void;
		touches: readonly TableName[];
		removeTouches?: readonly TableName[];
	};
}

/** Localizes the first issue per field of a failed schema check. */
export function validationError(
	schema: ZodType,
	value: unknown,
	localize: (key: string) => string,
	before?: object,
): MockApiError | null {
	const issues = writeValidationIssues(schema, value, before);
	if (!issues.length) return null;
	const fields: { [field: string]: string } = {};
	for (const issue of issues) {
		const field = issue.path.join('.') || '_';
		fields[field] ??= localize(issue.message.startsWith('error.') ? issue.message : 'error.validation');
	}
	return new MockApiError('validation', localize('error.validation'), fields);
}

/** Tenant-scoped CRUD with permission checks, optimistic revisions and audit entries, like the real API. */
export class TenantRepository<Name extends TenantTable> implements Repository<Row<Name>> {
	#db: WorkspaceCache;
	#context: RequestContext;
	#config: RepositoryConfig<Row<Name>>;

	constructor(db: WorkspaceCache, context: RequestContext, config: RepositoryConfig<Row<Name>>) {
		this.#db = db;
		this.#context = context;
		this.#config = config;
	}

	list(where: (row: Row<Name>) => boolean = () => true): Promise<Row<Name>[]> {
		return this.#db.request(() => {
			const tenantId = this.#authorize(this.#config.read);
			return this.#rows().filter(
				(row) => row.tenantId === tenantId && (this.#config.visible?.(row) ?? true) && where(row),
			);
		});
	}

	get(id: Row<Name>['id']): Promise<Row<Name>> {
		return this.#db.request(() => this.#find(id, this.#authorize(this.#config.read)));
	}

	create(draft: Draft<Row<Name>>, id: Row<Name>['id'] = newId()): Promise<Row<Name>> {
		return this.#db.request(() => {
			const tenantId = this.#authorize(this.#config.write);
			this.#validate(draft);
			if (this.#rows().some((row) => row.id === id))
				throw new MockApiError('conflict', this.#context.localize('error.conflict'));
			const record = stamp<Row<Name>>({ ...draft, id, tenantId } as unknown as Row<Name>);
			this.#allow(record);
			this.#config.check?.(null, record);
			this.#rows().push(record);
			this.#record('created', record);
			this.#config.after?.run(null, record);
			return record;
		}, this.#changed());
	}

	update(id: Row<Name>['id'], revision: number, patch: Patch<Row<Name>>): Promise<Row<Name>> {
		return this.#db.request(() => {
			const tenantId = this.#authorize(this.#config.write);
			const current = this.#find(id, tenantId);
			if (current.revision !== revision) throw new MockApiError('conflict', this.#context.localize('error.conflict'));
			const next = {
				...current,
				...patch,
				id: current.id,
				tenantId,
				revision: current.revision + 1,
				updatedAt: new Date().toISOString(),
			} as Row<Name>;
			this.#validate(next, current);
			this.#allow(current);
			this.#allow(next);
			this.#config.check?.(current, next);
			this.#db.replace(this.#config.table, this.#rows().map((row) => (row.id === id ? next : row)) as never);
			this.#record('updated', next);
			this.#config.after?.run(current, next);
			return next;
		}, this.#changed());
	}

	remove(id: Row<Name>['id']): Promise<void> {
		return this.#db.request(() => {
			const tenantId = this.#authorize(this.#config.write);
			const current = this.#find(id, tenantId);
			this.#allow(current);
			const kept = this.#config.keeps?.(current);
			if (kept) throw kept;
			this.#db.replace(this.#config.table, this.#rows().filter((row) => row.id !== id) as never);
			this.#record('deleted', current);
			this.#config.after?.run(current, null);
		}, [...this.#changed(), ...(this.#config.after?.removeTouches ?? [])]);
	}

	/** Puts a removed record back, used by undo. */
	restore(record: Row<Name>): Promise<Row<Name>> {
		return this.#db.request(() => {
			const tenantId = this.#authorize(this.#config.write);
			if (record.tenantId !== tenantId)
				throw new MockApiError('unauthorized', this.#context.localize('error.unauthorized'));
			this.#validate(record);
			this.#allow(record);
			this.#rows().push(record);
			this.#record('restored', record);
			this.#config.after?.run(null, record);
			return record;
		}, this.#changed());
	}

	#rows(): Row<Name>[] {
		return this.#db.table(this.#config.table) as Row<Name>[];
	}

	#changed(): TableName[] {
		return [
			this.#config.table,
			...(this.#config.audit ? (['audit'] as const) : []),
			...(this.#config.after?.touches ?? []),
		];
	}

	#authorize(permission: Permission | null): TenantId {
		const tenantId = this.#context.tenantId();
		if (!tenantId || !this.#context.can(permission)) {
			throw new MockApiError('unauthorized', this.#context.localize('error.unauthorized'));
		}
		return tenantId;
	}

	#allow(row: Row<Name>) {
		if (this.#config.allows && !this.#config.allows(row))
			throw new MockApiError('forbidden', this.#context.localize('error.forbidden'));
	}

	#find(id: string, tenantId: TenantId): Row<Name> {
		const row = this.#rows().find(
			(candidate) =>
				candidate.id === id && candidate.tenantId === tenantId && (this.#config.visible?.(candidate) ?? true),
		);
		if (!row) throw new MockApiError('not_found', this.#context.localize('error.ws.not_found'));
		return row;
	}

	#validate(value: unknown, before?: object) {
		if (!this.#config.schema) return;
		const error = validationError(this.#config.schema, value, (key) => this.#context.localize(key), before);
		if (error) throw error;
	}

	#record(action: string, record: Row<Name>) {
		const audit = this.#config.audit;
		const actorId = this.#context.actorId();
		if (!audit || !actorId) return;
		appendAudit(this.#db, {
			tenantId: record.tenantId,
			actorId,
			action: `${audit.kind}.${action}`,
			target: { kind: audit.kind, id: record.id, label: audit.label(record) },
		});
	}
}

/** The caller of a demo request that needs `permission`, or the error the API would answer with. */
export function allowedCaller(context: RequestContext, permission: Permission) {
	const tenantId = context.tenantId();
	const actorId = context.actorId();
	if (!tenantId || !actorId) throw mockError(context, 'unauthorized', 'error.unauthorized');
	if (!context.can(permission)) throw mockError(context, 'forbidden', 'error.forbidden');
	return { tenantId, actorId };
}

/** An API error of the demo backend, with its message in the caller's language. */
export function mockError(context: RequestContext, code: ConstructorParameters<typeof MockApiError>[0], key: string) {
	return new MockApiError(code, context.localize(key));
}

export function appendAudit(db: WorkspaceCache, entry: Draft<AuditEntry> & { tenantId: TenantId; mergedId?: string }) {
	db.table('audit').push(stamp<AuditEntry>({ ...entry, id: newId() }));
}
