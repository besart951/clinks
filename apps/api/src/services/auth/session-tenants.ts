import { setScope, type Tx } from '@clinks/db/scope';
import { admitsMember } from './two-factor-policy.ts';

/** A tenant requiring a second factor can keep the membership while withholding the role. */
export async function sessionTenant(tx: Tx, userId: string, tenantId: string | null) {
	if (!tenantId) return null;
	await setScope(tx, { tenantId, userId });
	const member = await tx
		.selectFrom('memberships')
		.select('roleId')
		.where('tenantId', '=', tenantId)
		.where('userId', '=', userId)
		.where('status', '=', 'active')
		.executeTakeFirst();
	const role = member && (await admitsMember(tx, tenantId, userId)) ? member.roleId : null;
	await setScope(tx, { tenantId: null, userId: null });
	return member ? { tenantId, role } : null;
}

export async function firstTenant(tx: Tx, userId: string): Promise<string | null> {
	await setScope(tx, { tenantId: null, userId });
	const row = await tx
		.selectFrom('memberships')
		.select('tenantId')
		.where('userId', '=', userId)
		.where('status', '=', 'active')
		.orderBy('createdAt')
		.executeTakeFirst();
	await setScope(tx, { tenantId: null, userId: null });
	return row?.tenantId ?? null;
}
