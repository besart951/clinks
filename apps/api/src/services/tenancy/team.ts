import type { TeamResponse } from '@clinks/contracts/account/team';
import { type Tx } from '@clinks/db/scope';
import type { Permission } from '@clinks/domain/modules';
import { roleGrants } from '@clinks/domain/permissions';
import type { AccessClaims } from '../../tokens.ts';
import type { Services } from '../context.ts';
import { activeRole } from '../permissions.ts';
import { withSettingsAccess } from './access.ts';
type Dependencies = Pick<Services, 'db' | 'now'>;

export class TeamDirectory {
	readonly #services: Dependencies;
	constructor(services: Dependencies) {
		this.#services = services;
	}
	list(claims: AccessClaims): Promise<TeamResponse> {
		return withSettingsAccess(this.#services.db, claims, 'readTeam', async (tx, tenantId) => {
			const roles = await tx
				.selectFrom('roles')
				.select(['id', 'tenantId', 'name', 'kind', 'permissions', 'template'])
				.where('tenantId', '=', tenantId)
				.execute();
			const members = await tx
				.selectFrom('memberships')
				.innerJoin('users', 'users.id', 'memberships.userId')
				.select([
					'memberships.id',
					'tenantId',
					'roleId',
					'userId',
					'status',
					'jobTitle',
					'email',
					'firstName',
					'lastName',
					'avatarColor',
					'avatarDataUrl',
				])
				.where('tenantId', '=', tenantId)
				.execute();
			const access = roleGrants(await activeRole(tx, tenantId, claims.sub), 'team.manage')
				? await this.#access(tx, tenantId)
				: null;
			return {
				roles: roles.map((role) => ({ ...role, permissions: role.permissions as Permission[] })),
				people: members.map(({ email, firstName, lastName, avatarColor, avatarDataUrl, ...membership }) => ({
					membership,
					user: { id: membership.userId, email, firstName, lastName, avatarColor, avatarDataUrl },
					access: access ? (access.get(membership.userId) ?? { lastActiveAt: null, devices: 0 }) : null,
				})),
			};
		});
	}
	/** Last sign-in and signed-in devices per person, from the refresh tokens kept for this workspace. */
	async #access(tx: Tx, tenantId: string) {
		const now = this.#services.now();
		const rows = await tx
			.selectFrom('auth.refreshTokens')
			.select((eb) => [
				'userId',
				eb.fn.max('createdAt').as('lastActiveAt'),
				eb.fn
					.count<number>('familyId')
					.distinct()
					.filterWhere((w) =>
						w.and([w('revokedAt', 'is', null), w('replacedAt', 'is', null), w('expiresAt', '>', now)]),
					)
					.as('devices'),
			])
			.where('tenantId', '=', tenantId)
			.groupBy('userId')
			.execute();
		return new Map(
			rows.map((row) => [
				row.userId,
				{ lastActiveAt: new Date(row.lastActiveAt).toISOString(), devices: Number(row.devices) },
			]),
		);
	}
}
