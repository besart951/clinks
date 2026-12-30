import { inScope } from '@clinks/db/scope';
import type { Permission } from '@clinks/domain/modules';
import type { Db } from '@clinks/db/client';
import type { CurrentMembership } from './room-access.ts';
import type { RoomStore } from './room-store.ts';

export function currentMembership(db: Db): CurrentMembership {
	return (identity) =>
		inScope(db, identity, async (tx) => {
			const role = await tx
				.selectFrom('memberships')
				.innerJoin('roles', 'roles.id', 'memberships.roleId')
				.innerJoin('tenants', 'tenants.id', 'memberships.tenantId')
				.select(['roles.kind', 'roles.permissions', 'tenants.enabledModules'])
				.where('memberships.status', '=', 'active')
				.where('memberships.userId', '=', identity.userId)
				.where('memberships.tenantId', '=', identity.tenantId)
				.executeTakeFirst();
			const session = await tx
				.selectFrom('auth.refreshTokens')
				.select('id')
				.where('familyId', '=', identity.familyId)
				.where('userId', '=', identity.userId)
				.where('revokedAt', 'is', null)
				.where('replacedAt', 'is', null)
				.where('expiresAt', '>', new Date())
				.executeTakeFirst();

			if (!role || !session) return null;
			return {
				kind: role.kind,
				permissions: role.permissions as Permission[],
				planner: role.enabledModules.includes('planner'),
			};
		});
}

export function postgresRooms(db: Db): RoomStore {
	return {
		read(scope) {
			return inScope(
				db,
				scope,
				async (tx) =>
					(
						await tx
							.selectFrom('planningRooms')
							.select('state')
							.where('tenantId', '=', scope.tenantId)
							.executeTakeFirst()
					)?.state ?? null,
			);
		},
		write(scope, state) {
			return inScope(db, scope, async (tx) => {
				const bytes = Buffer.from(state);
				await tx
					.insertInto('planningRooms')
					.values({ tenantId: scope.tenantId, state: bytes })
					.onConflict((c) => c.column('tenantId').doUpdateSet({ state: bytes, updatedAt: new Date() }))
					.execute();
			});
		},
	};
}
