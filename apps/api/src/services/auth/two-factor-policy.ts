import { setScope, type Tx } from '@clinks/db/scope';

/** Whether the user signs in with a second factor. */
export async function hasTwoFactor(tx: Tx, userId: string): Promise<boolean> {
	const credentials = await tx
		.selectFrom('auth.credentials')
		.select('totpEnabledAt')
		.where('userId', '=', userId)
		.executeTakeFirst();
	return (
		credentials?.totpEnabledAt != null ||
		!!(await tx
			.selectFrom('auth.phoneDevices')
			.select('id')
			.where('userId', '=', userId)
			.where('revokedAt', 'is', null)
			.executeTakeFirst())
	);
}

/**
 * Whether the tenant lets this member in: it does not require a second factor, or they have one. The tenant must be
 * visible in the transaction's scope.
 */
export async function admitsMember(tx: Tx, tenantId: string, userId: string): Promise<boolean> {
	const tenant = await tx
		.selectFrom('tenants')
		.select('requireTwoFactor')
		.where('id', '=', tenantId)
		.executeTakeFirst();
	return !tenant?.requireTwoFactor || hasTwoFactor(tx, userId);
}

/** Whether one of the tenants the user works in requires a second factor. Sets and clears the scope itself. */
export async function twoFactorRequiredOf(tx: Tx, userId: string): Promise<boolean> {
	await setScope(tx, { tenantId: null, userId });
	const row = await tx
		.selectFrom('memberships')
		.innerJoin('tenants', 'tenants.id', 'memberships.tenantId')
		.select('tenants.id')
		.where('memberships.userId', '=', userId)
		.where('memberships.status', '=', 'active')
		.where('tenants.requireTwoFactor', '=', true)
		.executeTakeFirst();
	await setScope(tx, { tenantId: null, userId: null });
	return row !== undefined;
}
