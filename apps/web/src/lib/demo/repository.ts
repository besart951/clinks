import { currentCaller, sameCaller } from '../data/session-scope.ts';
import { newId, type TenantId } from '@clinks/domain/ids';
import {
	permits,
	type RecordPolicy,
	type RepositoryContext,
	repositoryScope,
	requireVisible,
	revise,
	revisionConflict,
	validateRecord,
} from '../data/record-policy.ts';
import type { AuditTargetKind } from '@clinks/domain/activity';
import type { Permission } from '@clinks/domain/modules';
import type { Draft, Patch, Repository } from '@clinks/contracts/repository';
import { stamp, type TableTransaction, type TableName } from '../data/database.ts';
import { ApiError } from '../data/api-error.ts';
import { appendAudit, type RequestContext, type Row, type TenantTable } from '../data/repository.ts';

export interface RepositoryConfig<Name extends TenantTable, T = Row<Name>> extends RecordPolicy<T> {
	table: Name;
	/** A write check per row on top of `write`, like the real API's (e.g. a contact role's own write right). */
	allows?: (row: T) => boolean;
	/** A business rule the API checks before writing; throws its `ApiError` (e.g. a paused client's visit). */
	check?: (before: T | null, after: T, fields: readonly string[]) => void;
	/** The error a removal is refused with: others still need the record, or the caller may not remove all of it. */
	keeps?: (row: T) => ApiError | null;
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

/** Tenant-scoped CRUD with permission checks, optimistic revisions and audit entries, like the real API. */
export class TenantRepository<Name extends TenantTable> implements Repository<Row<Name>> {
	readonly #db: TableTransaction;
	readonly #context: RepositoryContext;
	readonly #config: RepositoryConfig<Name>;

	constructor(db: TableTransaction, context: RepositoryContext, config: RepositoryConfig<Name>) {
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
		return this.#db.request(this.prepareGet(id));
	}
	prepareGet(id: Row<Name>['id']) {
		return () => this.#find(id, this.#authorize(this.#config.read));
	}

	create(draft: Draft<Row<Name>>, id: Row<Name>['id'] = newId()): Promise<Row<Name>> {
		const write = this.prepareCreate(draft, id);
		return this.#db.request(write.apply, write.tables);
	}
	prepareCreate(draft: Draft<Row<Name>>, id: Row<Name>['id']) {
		return {
			tables: this.#changed(),
			apply: () => {
				const tenantId = this.#authorize(this.#config.write);
				const record = stamp<Row<Name>>({ ...draft, id, tenantId } as Row<Name>);
				return this.#insert(record, 'created');
			},
		};
	}

	update(id: Row<Name>['id'], revision: number, patch: Patch<Row<Name>>): Promise<Row<Name>> {
		const write = this.prepareUpdate(id, revision, patch);
		return this.#db.request(write.apply, write.tables);
	}
	prepareUpdate(id: Row<Name>['id'], revision: number, patch: Patch<Row<Name>>) {
		return {
			tables: this.#changed(),
			apply: () => {
				const tenantId = this.#authorize(this.#config.write);
				const current = this.#find(id, tenantId);
				const { next, fields } = revise<Row<Name>>(this.#context, this.#config, current, revision, patch);
				this.#allow(current);
				this.#allow(next);
				this.#config.check?.(current, next, Object.keys(fields));
				this.#db.replace(
					this.#config.table,
					this.#rows().map((row) => (row.id === id ? next : row)),
				);
				this.#record('updated', next);
				this.#config.after?.run(current, next);
				return next;
			},
		};
	}

	remove(id: Row<Name>['id']): Promise<void> {
		const write = this.prepareRemove(id);
		return this.#db.request(write.apply, write.tables);
	}
	prepareRemove(id: Row<Name>['id'], revision?: number) {
		return {
			tables: [...this.#changed(), ...(this.#config.after?.removeTouches ?? [])],
			apply: () => {
				const tenantId = this.#authorize(this.#config.write);
				const current = this.#find(id, tenantId);
				if (revision !== undefined && revision !== current.revision) throw revisionConflict(this.#context);
				this.#allow(current);
				const kept = this.#config.keeps?.(current);
				if (kept) throw kept;
				this.#db.replace(
					this.#config.table,
					this.#rows().filter((row) => row.id !== id),
				);
				this.#record('deleted', current);
				this.#config.after?.run(current, null);
			},
		};
	}

	/** Puts a removed record back, used by undo. */
	restore(record: Row<Name>): Promise<Row<Name>> {
		return this.#db.request(() => {
			const tenantId = this.#authorize(this.#config.write);
			if (record.tenantId !== tenantId)
				throw new ApiError('unauthorized', this.#context.localize('error.unauthorized'));
			return this.#insert(record, 'restored');
		}, this.#changed());
	}

	#insert(record: Row<Name>, action: 'created' | 'restored') {
		validateRecord(this.#context, this.#config.schema, record);
		if (this.#rows().some((row) => row.id === record.id)) throw revisionConflict(this.#context);
		const local = structuredClone(record);
		this.#allow(local);
		this.#config.check?.(null, local, Object.keys(local));
		this.#rows().push(local);
		this.#record(action, local);
		this.#config.after?.run(null, local);
		return local;
	}

	#rows(): Row<Name>[] {
		return this.#db.table(this.#config.table);
	}

	#changed(): TableName[] {
		return [
			this.#config.table,
			...(this.#config.audit ? (['audit'] as const) : []),
			...(this.#config.after?.touches ?? []),
		];
	}

	#authorize(permission: Permission | null): TenantId {
		return repositoryScope(this.#context, permission).tenantId;
	}

	#allow(row: Row<Name>) {
		if (this.#config.allows && !this.#config.allows(row))
			throw new ApiError('forbidden', this.#context.localize('error.forbidden'));
	}

	#find(id: string, tenantId: TenantId): Row<Name> {
		const row = this.#rows().find((candidate) => candidate.id === id && candidate.tenantId === tenantId);
		return requireVisible(this.#context, this.#config, row);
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
	const { tenantId, actorId, scopeVersion } = currentCaller(context);
	if (!tenantId || !actorId) throw mockError(context, 'unauthorized', 'error.unauthorized');
	if (!permits(context, permission)) throw mockError(context, 'forbidden', 'error.forbidden');
	return { tenantId, actorId, scopeVersion };
}

/**
 * Long-running work can finish before the simulated network request starts.
 * Only the initiating user in the initiating tenant may commit its result.
 */
export function recheckCaller(
	context: RequestContext,
	permission: Permission,
	expected: ReturnType<typeof allowedCaller>,
) {
	const caller = allowedCaller(context, permission);
	if (!sameCaller(context, expected)) throw mockError(context, 'forbidden', 'error.forbidden');
	return caller;
}

/** An API error of the demo backend, with its message in the caller's language. */
export function mockError(
	context: Pick<RequestContext, 'localize'>,
	code: ConstructorParameters<typeof ApiError>[0],
	key: string,
) {
	return new ApiError(code, context.localize(key), {}, key);
}
