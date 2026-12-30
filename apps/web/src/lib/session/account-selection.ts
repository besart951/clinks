import type { TenantId, UserId } from '@clinks/domain/ids';
import type { AccountSnapshot, ProfileOperations } from '../data/account.ts';
import type { SessionGateway } from './auth-gateway.ts';
import { ApiError } from '../data/api-error.ts';
import type { SessionCache } from './session-cache.ts';

export type SnapshotReader = Pick<ProfileOperations, 'snapshotFor'>;
export type SelectedAccount = { snapshot: AccountSnapshot; tenantId: TenantId | null };

function selectedTenant(snapshot: AccountSnapshot, preferred: TenantId | null) {
	return (
		snapshot.memberships.find((member) => member.tenantId === preferred)?.tenantId ??
		snapshot.memberships[0]?.tenantId ??
		null
	);
}

/** Keep tenant selection on the gateway ahead of publishing the first local screen. */
export class AccountSelection {
	constructor(
		private readonly account: SnapshotReader,
		private readonly gateway: Pick<SessionGateway, 'switchTenant'>,
	) {}

	read(userId: UserId) {
		return this.account.snapshotFor(userId);
	}

	async select(
		snapshot: AccountSnapshot,
		preferred: TenantId | null,
		current: TenantId | null = null,
	): Promise<SelectedAccount> {
		const tenantId = selectedTenant(snapshot, preferred);
		if (tenantId && tenantId !== current) await this.gateway.switchTenant(tenantId);
		return { snapshot, tenantId };
	}

	async load(userId: UserId, preferred: TenantId | null, current: TenantId | null = null) {
		return this.select(await this.read(userId), preferred, current);
	}
}

export function offlineAccount(
	cache: Pick<SessionCache, 'snapshot'>,
	userId: UserId | undefined,
	preferred: TenantId | null,
	error: unknown,
): SelectedAccount | null {
	// An explicit denial is authoritative, even if an old snapshot is available.
	if (!userId || !(error instanceof ApiError) || (error.code !== 'offline' && error.code !== 'internal')) return null;
	const snapshot = cache.snapshot();
	if (!snapshot || snapshot.user.id !== userId) return null;
	return { snapshot, tenantId: selectedTenant(snapshot, preferred) };
}
