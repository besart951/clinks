import type { roleUpdate } from '@clinks/contracts/account/team';
import { coversRole } from '@clinks/domain/permissions';
import { templateFor } from '@clinks/domain/products';
import type { z } from 'zod';
import { uuid } from '../../crypto.ts';
import { ApiError, forbidden } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services } from '../context.ts';
import { withSettingsAccess } from './access.ts';
type Dependencies = Pick<Services, 'db' | 'now'>;

export class RoleManagement {
	readonly #services: Dependencies;
	constructor(services: Dependencies) {
		this.#services = services;
	}
	#change(claims: AccessClaims, id: string, input?: z.infer<typeof roleUpdate>, caller: Caller | null = null) {
		return withSettingsAccess(this.#services.db, claims, 'roles.manage', async (tx, tenantId, actor) => {
			const saved = await tx
				.selectFrom('roles')
				.selectAll()
				.where('tenantId', '=', tenantId)
				.where('id', '=', id)
				.executeTakeFirst();
			if (!saved && (!input || input.id)) throw new ApiError(404, 'error.role_not_found');
			if (saved && saved.kind !== 'custom') throw new ApiError(403, 'error.ws.protected_role');
			if (saved && !coversRole(actor, saved)) throw forbidden();
			if (input && !coversRole(actor, { kind: 'custom', permissions: input.permissions })) throw forbidden();
			if (!input) {
				const used = await tx.selectFrom('memberships').select('id').where('roleId', '=', id).executeTakeFirst();
				const invited = await tx.selectFrom('invitations').select('id').where('roleId', '=', id).executeTakeFirst();
				if (used || invited) throw new ApiError(409, 'error.ws.role_in_use');
				await tx.deleteFrom('roles').where('id', '=', id).execute();
			} else if (saved) {
				await tx
					.updateTable('roles')
					.set((tx) => ({
						name: input.name,
						permissions: input.permissions,
						revision: tx('revision', '+', 1),
						updatedAt: this.#services.now(),
					}))
					.where('id', '=', id)
					.execute()
					.catch((error: { code?: string }) => {
						if (error.code === '23505') throw new ApiError(409, 'error.conflict');
						throw error;
					});
			} else
				await tx
					.insertInto('roles')
					.values({ tenantId, id, kind: 'custom', name: input.name, permissions: input.permissions })
					.execute()
					.catch((error: { code?: string }) => {
						if (error.code === '23505') throw new ApiError(409, 'error.conflict');
						throw error;
					});
			await audit(
				tx,
				{
					tenantId,
					actorId: claims.sub,
					action: input ? (saved ? 'role.updated' : 'role.created') : 'role.deleted',
					target: id,
				},
				caller,
			);
			return { id };
		});
	}
	/** A template role goes back to the rights of its template; its name and members stay. */
	reset(claims: AccessClaims, id: string, caller: Caller | null = null) {
		return withSettingsAccess(this.#services.db, claims, 'roles.manage', async (tx, tenantId, actor) => {
			const saved = await tx
				.selectFrom('roles')
				.selectAll()
				.where('tenantId', '=', tenantId)
				.where('id', '=', id)
				.executeTakeFirst();
			const template = templateFor(saved?.template);
			if (!saved || !template) throw new ApiError(404, 'error.role_not_found');
			if (!coversRole(actor, saved) || !coversRole(actor, { kind: 'custom', permissions: template.permissions }))
				throw forbidden();
			await tx
				.updateTable('roles')
				.set((tx) => ({
					permissions: [...template.permissions],
					revision: tx('revision', '+', 1),
					updatedAt: this.#services.now(),
				}))
				.where('id', '=', id)
				.execute();
			await audit(tx, { tenantId, actorId: claims.sub, action: 'role.reset', target: id }, caller);
		});
	}
	save(claims: AccessClaims, input: z.infer<typeof roleUpdate>, caller: Caller | null = null) {
		return this.#change(claims, input.id ?? uuid(), input, caller);
	}

	remove(claims: AccessClaims, id: string, caller: Caller) {
		return this.#change(claims, id, undefined, caller);
	}
}
