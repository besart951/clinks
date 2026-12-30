import type { Db } from '@clinks/db/client';
import type { Tx } from '@clinks/db/scope';
import type { AccessClaims } from '../../tokens.ts';
import type { Caller } from '../context.ts';
import { audit } from '../audit.ts';
import { requirePermission, withPermission, type MemberScope } from '../permissions.ts';

export type ManageSettings = <T>(claims: AccessClaims, work: (tx: Tx, scope: MemberScope) => Promise<T>) => Promise<T>;

export function mailAdministration(db: Db) {
	const read: ManageSettings = (claims, work) => withPermission(db, claims, 'settings.manage', work);
	const change: ManageSettings = (claims, work) =>
		read(claims, async (tx, scope) => {
			// Serialize address rotation, default selection and domain removal for this tenant only.
			await tx
				.selectFrom('tenants')
				.select('id')
				.where('id', '=', scope.tenantId)
				.forNoKeyUpdate()
				.executeTakeFirstOrThrow();
			await requirePermission(tx, scope.tenantId, scope.userId, 'settings.manage');
			return work(tx, scope);
		});
	return { read, change };
}
export function recordChange(
	tx: Tx,
	scope: MemberScope,
	caller: Caller,
	action: string,
	target: string,
	meta?: Record<string, unknown>,
) {
	return audit(tx, { action, actorId: scope.userId, tenantId: scope.tenantId, target, meta }, caller);
}
