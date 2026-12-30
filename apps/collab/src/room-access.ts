import type { Role } from '@clinks/domain/tenancy';
import { roleGrants } from '@clinks/domain/permissions';
import { connectionAccess } from './connection-access.ts';

export interface RoomScope {
	readonly tenantId: string;
	readonly userId: string;
}
export interface Identity extends RoomScope {
	readonly familyId: string;
	readonly exp: number;
}
export type Membership = Pick<Role, 'kind' | 'permissions'> & { planner: boolean };
export type VerifyToken = (token: string) => Promise<Identity>;
export type CurrentMembership = (identity: Identity) => Promise<Membership | null>;

export function matchRoom(scope: RoomScope, name: string) {
	if (name !== 'planner/' + scope.tenantId) throw Error('forbidden');
	return scope;
}

/** Each connection keeps its own cached decision and re-reads the session and the role together. */
export function roomAccess(verify: VerifyToken, current: CurrentMembership, now = Date.now) {
	return async (token: string, documentName: string) => {
		const identity = await verify(token);
		const scope = matchRoom(identity, documentName);
		const canWrite = connectionAccess(
			identity.exp,
			async () => {
				const membership = await current(identity);
				if (!membership?.planner || !roleGrants(membership, 'planner.read')) throw Error('forbidden');
				return roleGrants(membership, 'planner.write');
			},
			now,
		);
		return { tenantId: scope.tenantId, userId: scope.userId, canWrite };
	};
}
export type RoomAccess = ReturnType<typeof roomAccess>;
