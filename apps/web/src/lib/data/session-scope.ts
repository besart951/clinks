import { ApiError } from './api-error.ts';
import type { TenantId, UserId } from '@clinks/domain/ids';

export interface CallerIdentity {
	tenantId(): TenantId | null;
	actorId(): UserId | null;
	/** Public links can operate without a signed-in session. */
	scopeVersion?(): number;
}

export function currentCaller(source: CallerIdentity) {
	return { tenantId: source.tenantId(), actorId: source.actorId(), scopeVersion: source.scopeVersion?.() };
}

export function sameCaller(source: CallerIdentity, expected: ReturnType<typeof currentCaller>) {
	return (
		expected.scopeVersion === source.scopeVersion?.() &&
		expected.tenantId === source.tenantId() &&
		expected.actorId === source.actorId()
	);
}

export interface ScopedSource {
	readonly session: {
		readonly user: { readonly id: UserId } | null;
		readonly tenantId: TenantId | null;
		readonly scopeVersion?: number;
	};
	t(key: string): string;
}

/** Pending operations must belong to the same user and tenant from start to finish. */
export function sessionScope(source: ScopedSource, expectedTenant?: TenantId) {
	const { tenantId, user, scopeVersion } = source.session;
	const userId = user?.id;
	const denied = () => new ApiError('unauthorized', source.t('error.unauthorized'));
	if (!tenantId || !userId || (expectedTenant !== undefined && expectedTenant !== tenantId)) throw denied();
	function active() {
		return (
			source.session.scopeVersion === scopeVersion &&
			source.session.tenantId === tenantId &&
			source.session.user?.id === userId
		);
	}
	return {
		tenantId,
		userId,
		active,
		check() {
			if (!active()) throw denied();
		},
	};
}
