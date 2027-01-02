import type { CheckoutRequest } from '@clinks/contracts/billing';
import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import { inScope, type Tx } from '@clinks/db/scope';
import type { PlanCode } from '@clinks/domain/modules';
import { planFor } from '@clinks/domain/plans';
import { ApiError, forbidden } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import type { Services, WithConfig } from '../context.ts';
import { requirePermission, type MemberScope } from '../permissions.ts';
import type { SubscriptionCheckout } from '../ports/billing.ts';

type Dependencies = Pick<Services, 'db'> & WithConfig<'WEB_ORIGIN'> & { billing?: SubscriptionCheckout };
function required(provider: SubscriptionCheckout | undefined) {
	if (!provider) throw new ApiError(503, 'error.billing.unavailable');
	return provider;
}
async function checkoutSeats(tx: Tx, tenantId: string, plan: PlanCode) {
	const { count } = await tx
		.selectFrom('memberships')
		.select((eb) => eb.fn.countAll().as('count'))
		.where('tenantId', '=', tenantId)
		.where('status', '=', 'active')
		.executeTakeFirstOrThrow();
	const seats = Number(count);
	if (seats > planFor(plan).includedSeats) throw new ApiError(409, 'error.billing.seat_limit');
	return seats;
}

function bindCustomer({ db, billing }: Dependencies, scope: MemberScope, input?: CheckoutRequest) {
	const { tenantId, userId } = scope;
	return inScope(db, scope, async (tx) => {
		await requirePermission(tx, tenantId, userId, 'billing.manage');
		const tenant = await tx
			.selectFrom('tenants')
			.select(['id', 'billingExempt'])
			.where('id', '=', tenantId)
			.forUpdate()
			.executeTakeFirstOrThrow();
		if (tenant.billingExempt) throw new ApiError(409, 'error.billing.exempt');
		const account = () => tx.selectFrom('billingAccounts').select('customerId').where('tenantId', '=', tenantId);
		const existing = await account().executeTakeFirst();
		if (existing) return existing.customerId;
		await requirePermission(tx, tenantId, userId, 'billing.manage');
		const concurrent = await account().executeTakeFirst();
		if (concurrent) return concurrent.customerId;
		const provider = required(billing);
		// Avoid creating a customer for an invalid order. Recount once the binding is committed.
		if (input) await checkoutSeats(tx, tenantId, input.plan);
		const customerId = await provider.createCustomer(tenantId);
		await tx.insertInto('billingAccounts').values({ tenantId, customerId }).execute();
		return customerId;
	});
}
export async function openSubscription(services: Dependencies, claims: AccessClaims, input?: CheckoutRequest) {
	if (!claims.tenant_id) throw forbidden();
	const tenantId = claims.tenant_id;
	const scope = { tenantId, userId: claims.sub };
	const returnUrl = webLink(services.config.WEB_ORIGIN, publicRoutes.billing());
	const customer = await bindCustomer(services, scope, input);
	const provider = required(services.billing);
	const portal = () => provider.portal(customer, returnUrl);
	if (!input) return portal();
	// The customer binding must be committed before the provider can send a webhook.
	return inScope(services.db, scope, async (tx) => {
		await tx
			.selectFrom('billingAccounts')
			.select('tenantId')
			.where('tenantId', '=', tenantId)
			.where('customerId', '=', customer)
			.forUpdate()
			.executeTakeFirstOrThrow();
		await requirePermission(tx, tenantId, claims.sub, 'billing.manage');
		if (await provider.hasOpenSubscription(customer)) return portal();
		const seats = await checkoutSeats(tx, tenantId, input.plan);
		return provider.checkout({ customer, tenantId, returnUrl, plan: input.plan, cycle: input.cycle, seats });
	});
}
