import { inScope, type Tx } from '@clinks/db/scope';
import type { MediaAction, MediaScope } from '@clinks/domain/media';
import { sql } from 'kysely';
import { forbidden } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import type { Services } from '../context.ts';
import type { MemberScope } from '../permissions.ts';

export function editorialScope<T>(
	s: Pick<Services, 'db'>,
	claims: AccessClaims,
	scope: MediaScope,
	action: MediaAction | 'read',
	fn: (tx: Tx, actor: MemberScope) => Promise<T>,
) {
	if (!claims.tenant_id) throw forbidden();
	const actor = { tenantId: claims.tenant_id, userId: claims.sub };
	return inScope(s.db, actor, async (tx) => {
		const allowed =
			action === 'read'
				? sql<boolean>`media_can(${scope}, 'edit') OR media_can(${scope}, 'publish')`
				: sql<boolean>`media_can(${scope},${action})`;
		const permissions = await tx.selectNoFrom(allowed.as('allowed')).executeTakeFirstOrThrow();
		if (!permissions.allowed) throw forbidden();
		return fn(tx, actor);
	});
}
