import { type TenantId, type UserId } from '@clinks/domain/ids';
import type { Permission } from '@clinks/domain/modules';
import { roleGrants } from '@clinks/domain/permissions';
import { roleFor, type Caller } from '../../data/account.ts';
import { ApiError, type ErrorCode } from '../../data/api-error.ts';
import { appendAudit } from '../../data/repository.ts';
import type { TableReader } from '../../data/database.ts';

/** Resolve the current caller at operation time, even after switching tenants. */
export function accountAccess(db: TableReader, caller: Caller) {
	// Keep the stable code just as the API does. Open forms can be translated after the response arrives.
	function authError(code: ErrorCode, key: string, fields: Record<string, string> = {}) {
		return new ApiError(code, localize(key), fields, key);
	}

	function localize(key: string) {
		return caller.localize(key);
	}

	function requireUser(): UserId {
		const userId = caller.userId();
		if (!userId) throw new ApiError('unauthorized', localize('error.unauthorized'));
		return userId;
	}

	function requireTenant(): TenantId {
		const tenantId = caller.tenantId();
		if (!tenantId) throw new ApiError('unauthorized', localize('error.unauthorized'));
		return tenantId;
	}

	function requireSuperAdministrator() {
		const user = db.table('users').find((row) => row.id === caller.userId());
		if (user?.globalRole !== 'super_administrator') throw new ApiError('unauthorized', localize('error.unauthorized'));
	}

	function authorize(permission: Permission): TenantId {
		const tenantId = requireTenant();
		if (!roleGrants(roleFor(db, caller.userId(), tenantId), permission)) {
			throw new ApiError('unauthorized', localize('error.unauthorized'));
		}
		return tenantId;
	}

	function audit(
		tenantId: TenantId,
		action: string,
		kind: 'invitation' | 'membership' | 'role' | 'tenant',
		id: string,
		label: string,
		actor?: UserId,
	) {
		const actorId = actor ?? caller.userId();
		if (actorId) appendAudit(db, { tenantId, actorId, action, target: { kind, id, label } });
	}

	return { localize, authError, requireUser, requireTenant, requireSuperAdministrator, authorize, audit };
}
export type AccountAccess = ReturnType<typeof accountAccess>;
