import type { ChangePlan, NewPlan } from '@clinks/contracts/media-assignments';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import { asTenantSystem, type Tx } from '@clinks/db/scope';
import { mediaPermission, type MediaScope } from '@clinks/domain/media';
import { forbidden } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services } from '../context.ts';
import { requirePermission, withPermission, type MemberScope } from '../permissions.ts';
import { type GrantActor } from './grants.ts';
import { planRecipient, type PlanRecipient } from './plan-reads.ts';
import { personalPlanActions } from '@clinks/domain/personal-plans';
import { applyPlan } from './plan-commands.ts';
import { planDesk, playlistUpdates } from './plan-desk.ts';
import { conflict, reserveOperation } from './plan-operation.ts';

type Dependencies = Pick<Services, 'db' | 'now'>;
type Notify = (tx: Tx, ctx: ViewerContext, email: string) => Promise<void>;
export function planAdministration(s: Dependencies, notify: Notify) {
	function scoped<T>(
		claims: AccessClaims,
		scope: MediaScope,
		id: string,
		reserve: boolean,
		fn: (tx: Tx, a: GrantActor, r: PlanRecipient) => Promise<T>,
	) {
		return withPermission(s.db, claims, mediaPermission(scope, 'assign'), async (tx, m: MemberScope) => {
			await requirePermission(tx, m.tenantId, m.userId, scope === 'physio' ? 'physio.read' : 'spitex.read');
			if (
				scope === 'physio' &&
				!(await tx
					.selectFrom('party_roles')
					.select('id')
					.where('partyId', '=', id)
					.where('role', '=', 'patient')
					.executeTakeFirst())
			)
				throw forbidden();
			const a = { scope, tenantId: m.tenantId, actorId: m.userId };
			return asTenantSystem(tx, m, async (tx) => fn(tx, a, await planRecipient(tx, a, id, reserve)));
		});
	}
	return {
		updates: (claims: AccessClaims, playlistId: string, cursor?: string) =>
			withPermission(s.db, claims, 'physio.media.assign', async (tx, m) => {
				await requirePermission(tx, m.tenantId, m.userId, 'physio.read');
				return asTenantSystem(tx, m, async (db) => {
					return playlistUpdates(db, m.tenantId, playlistId, s.now(), cursor);
				});
			}),
		desk: (claims: AccessClaims, scope: MediaScope, id: string) =>
			scoped(claims, scope, id, false, async (tx, a, r) => {
				return planDesk(tx, a, r, s.now());
			}),
		save: (
			claims: AccessClaims,
			scope: MediaScope,
			id: string,
			planId: string,
			input: NewPlan | ChangePlan,
			caller: Caller,
		) =>
			scoped(claims, scope, id, true, async (tx, a, r) => {
				if (!r.viewerId || !r.email) throw conflict();

				const action = 'action' in input ? input.action : 'issue';
				const policy = personalPlanActions[action];
				if (policy.requiresAddress && !r.current) throw conflict();
				if (!(await reserveOperation(tx, a, input.operationId, planId, id, input))) return;
				await applyPlan({ tx, actor: a, viewerId: r.viewerId, planId, now: s.now() }, input);
				if (policy.notify) await notify(tx, a, r.email);
				await audit(
					tx,
					{ actorId: a.actorId, tenantId: a.tenantId, target: planId, action: 'media.plan.' + action },
					caller,
				);
			}),
	};
}
