import type { memberUpdate } from '@clinks/contracts/account/team';
import { asTenantSystem, type Tx } from '@clinks/db/scope';
import { coversRole } from '@clinks/domain/permissions';
import type { z } from 'zod';
import { ApiError, forbidden } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services } from '../context.ts';
import type { ActiveRole } from '../permissions.ts';
import { assertRoleAvailable } from './role-templates.ts';
import { withSettingsAccess } from './access.ts';
type Dependencies = Pick<Services, 'db' | 'now'>;

export class Memberships {
	readonly #services: Dependencies;
	constructor(services: Dependencies) {
		this.#services = services;
	}
	/** The membership to change, after checking that the caller may manage both its old and new role. */
	async #managed(tx: Tx, tenantId: string, actor: ActiveRole, id: string, roleId?: string, activate = false) {
		const current = await tx
			.selectFrom('memberships')
			.selectAll()
			.where('tenantId', '=', tenantId)
			.where('id', '=', id)
			.executeTakeFirst();
		if (!current) throw new ApiError(404, 'error.membership_not_found');
		const next = roleId ?? current.roleId;
		const roles = await tx
			.selectFrom('roles')
			.selectAll()
			.where('tenantId', '=', tenantId)
			.where('id', 'in', [next, current.roleId])
			.execute();
		const target = roles.find((role) => role.id === next);
		if (!target) throw new ApiError(404, 'error.role_not_found');
		if (next !== current.roleId || (activate && current.status === 'inactive'))
			await assertRoleAvailable(tx, tenantId, target);
		if (!roles.every((role) => coversRole(actor, role))) throw forbidden();
		const name = (roleId: string) => roles.find((role) => role.id === roleId)?.name ?? '';
		return { current, from: name(current.roleId), to: name(next) };
	}
	/** Ends every sign-in of the person in this workspace; their devices must sign in again. */
	async #signOut(tx: Tx, tenantId: string, userId: string) {
		const revoked = await tx
			.updateTable('auth.refreshTokens')
			.set({ revokedAt: this.#services.now() })
			.where('userId', '=', userId)
			.where('tenantId', '=', tenantId)
			.where('revokedAt', 'is', null)
			.returning('familyId')
			.execute();
		return new Set(revoked.map((row) => row.familyId)).size;
	}
	update(claims: AccessClaims, id: string, input: z.infer<typeof memberUpdate>, caller: Caller | null = null) {
		return withSettingsAccess(this.#services.db, claims, 'team.manage', async (tx, tenantId, actor) => {
			const { releaseVisits, ...changes } = input;
			const { current, from, to } = await this.#managed(
				tx,
				tenantId,
				actor,
				id,
				changes.roleId,
				changes.status === 'active',
			);
			await tx
				.updateTable('memberships')
				.set((tx) => ({ ...changes, revision: tx('revision', '+', 1), updatedAt: this.#services.now() }))
				.where('id', '=', id)
				.execute()
				.catch((error: { code?: string }) => {
					if (error.code === '23503') throw new ApiError(404, 'error.role_not_found');
					if (error.code === '23505') throw new ApiError(409, 'error.conflict');
					throw error;
				});
			const admin = await tx
				.selectFrom('memberships')
				.innerJoin('roles', 'roles.id', 'memberships.roleId')
				.select('memberships.id')
				.where('memberships.tenantId', '=', tenantId)
				.where('memberships.status', '=', 'active')
				.where('roles.kind', '=', 'administrator')
				.executeTakeFirst();
			if (!admin) throw new ApiError(409, 'error.ws.last_administrator');
			const log = (action: string, meta: Record<string, unknown> = {}) =>
				audit(tx, { tenantId, actorId: claims.sub, action, target: id, meta }, caller);
			if (changes.roleId && changes.roleId !== current.roleId) await log('membership.role_changed', { from, to });
			if (changes.status === 'inactive' && current.status === 'active') {
				const devices = await this.#signOut(tx, tenantId, current.userId);
				const visits = releaseVisits ? await this.#releaseVisits(tx, tenantId, claims.sub, current.userId) : 0;
				await log('membership.deactivated', { devices, visits });
			}
			if (changes.status === 'active' && current.status === 'inactive') await log('membership.reactivated');
			if (changes.jobTitle !== undefined && changes.jobTitle !== current.jobTitle) await log('membership.updated');
		});
	}
	signOut(claims: AccessClaims, id: string, caller: Caller | null = null) {
		return withSettingsAccess(this.#services.db, claims, 'team.manage', async (tx, tenantId, actor) => {
			const { current } = await this.#managed(tx, tenantId, actor, id);
			const devices = await this.#signOut(tx, tenantId, current.userId);
			await audit(
				tx,
				{ tenantId, actorId: claims.sub, action: 'membership.signed_out', target: id, meta: { devices } },
				caller,
			);
		});
	}
	/** Future Spitex visits of someone who leaves go back to the open visits, to be planned again. */
	#releaseVisits(tx: Tx, tenantId: string, actorId: string, userId: string) {
		return asTenantSystem(tx, { tenantId, userId: actorId }, async () => {
			const released = await tx
				.updateTable('appointments')
				.set((eb) => ({
					assigneeId: null,
					revision: eb('revision', '+', 1),
					updatedAt: this.#services.now(),
					reserveState: eb
						.case()
						.when('reserveState', '=', 'confirmed')
						.then('open' as const)
						.else(eb.ref('reserveState'))
						.end(),
				}))
				.where('tenantId', '=', tenantId)
				.where('assigneeId', '=', userId)
				.where('kind', '=', 'spitex')
				.where('startsAt', '>=', this.#services.now())
				.returning('id')
				.execute();
			if (released.length)
				await tx
					.updateTable('spitexReserveCandidates')
					.set((eb) => ({ status: 'declined', revision: eb('revision', '+', 1), updatedAt: this.#services.now() }))
					.where(
						'appointmentId',
						'in',
						released.map((r) => r.id),
					)
					.where('userId', '=', userId)
					.where('status', '=', 'confirmed')
					.execute();
			return released.length;
		});
	}
}
