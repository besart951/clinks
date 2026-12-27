import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import { inScope, type Tx } from '@clinks/db/scope';
import { planCodes, coreModules, type PlanCode } from '@clinks/domain/modules';
import { planFor } from '@clinks/domain/plans';
import Stripe from 'stripe';
import { z } from 'zod';
import type { PriceBook } from '../billing-config.ts';
import { ApiError, forbidden } from '../errors.ts';
import type { AccessClaims } from '../tokens.ts';
import type { Services } from './context.ts';
import { requirePermission } from './permissions.ts';
import { audit } from './audit.ts';
import { openCheckout, subscriptionState, webhookSubject } from './billing-stripe.ts';
import { addRoleTemplates } from './role-templates.ts';

export const checkoutRequest = z.object({ plan: z.enum(planCodes), cycle: z.enum(['monthly', 'yearly']) });
export type Billing = { stripe: Stripe; secret: string; prices: PriceBook; tax: boolean };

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

export class BillingService {
	readonly #services: Services;
	constructor(services: Services) {
		this.#services = services;
	}
	get gateway() {
		if (!this.#services.billing) throw new ApiError(503, 'error.billing.unavailable');
		return this.#services.billing;
	}
	async open(claims: AccessClaims, input?: z.infer<typeof checkoutRequest>) {
		if (!claims.tenant_id) throw forbidden();
		const tenantId = claims.tenant_id;
		const returnUrl = webLink(this.#services.config.WEB_ORIGIN, publicRoutes.billing());
		const scope = { tenantId, userId: claims.sub };
		const customer = await inScope(this.#services.db, scope, async (tx) => {
			await requirePermission(tx, tenantId, claims.sub, 'billing.manage');
			const account = () => tx.selectFrom('billingAccounts').select('customerId').where('tenantId', '=', tenantId);
			const existing = await account().executeTakeFirst();
			if (existing) return existing.customerId;
			// No billing row to lock yet. Only the first caller should create a customer.
			await tx.selectFrom('tenants').select('id').where('id', '=', tenantId).forUpdate().executeTakeFirstOrThrow();
			await requirePermission(tx, tenantId, claims.sub, 'billing.manage');
			const concurrent = await account().executeTakeFirst();
			if (concurrent) return concurrent.customerId;
			const { stripe } = this.gateway;
			// Avoid creating a customer for an invalid order. Recount once the binding is committed.
			if (input) await checkoutSeats(tx, tenantId, input.plan);
			const created = await stripe.customers.create(
				{ metadata: { clinks_tenant: tenantId } },
				{ idempotencyKey: 'clinks-customer-' + tenantId },
			);
			await tx.insertInto('billingAccounts').values({ tenantId, customerId: created.id }).execute();
			return created.id;
		});
		const { stripe, prices, tax } = this.gateway;
		const portal = async () => {
			const session = await stripe.billingPortal.sessions.create({ customer, return_url: returnUrl });
			return { url: session.url };
		};
		if (!input) return portal();
		// The customer binding must be committed before Stripe can send a webhook.
		return inScope(this.#services.db, scope, async (tx) => {
			await tx
				.selectFrom('billingAccounts')
				.select('tenantId')
				.where('tenantId', '=', tenantId)
				.where('customerId', '=', customer)
				.forUpdate()
				.executeTakeFirstOrThrow();
			await requirePermission(tx, tenantId, claims.sub, 'billing.manage');
			if ((await subscriptionState(stripe, customer)).hasOpen) return portal();
			const seats = await checkoutSeats(tx, tenantId, input.plan);
			return openCheckout(stripe, {
				customer,
				tenantId,
				returnUrl,
				price: prices[input.plan][input.cycle],
				priceIds: Object.values(prices).flatMap((pair) => Object.values(pair)),
				seats,
				tax,
			});
		});
	}
	async webhook(raw: string, signature: string) {
		const { stripe, secret, prices } = this.gateway;
		let event: Stripe.Event;
		try {
			event = stripe.webhooks.constructEvent(raw, signature, secret);
		} catch {
			throw new ApiError(400, 'error.validation');
		}
		const subject = webhookSubject(event);
		if (!subject || typeof subject.customer !== 'string') return;
		const customer = await stripe.customers.retrieve(subject.customer);
		if (customer.deleted) return;
		const tenant = z.uuid().safeParse(customer.metadata.clinks_tenant);
		if (!tenant.success || ('reference' in subject && subject.reference !== tenant.data)) return;
		const tenantId = tenant.data;
		await inScope(this.#services.db, { tenantId, userId: null }, async (tx) => {
			const account = await tx
				.selectFrom('billingAccounts')
				.selectAll()
				.where('tenantId', '=', tenantId)
				.where('customerId', '=', customer.id)
				.forUpdate()
				.executeTakeFirst();
			if (!account) return;
			const fresh = await tx
				.insertInto('billingEvents')
				.values({ id: event.id, tenantId })
				.onConflict((c) => c.doNothing())
				.returning('id')
				.executeTakeFirst();
			if (!fresh) return;
			// Reading the current subscription under the tenant lock also handles unordered webhook delivery.
			const { current, inGrace, status } = await subscriptionState(stripe, customer.id);
			const item = current?.items.data.find((item) =>
				Object.values(prices).some((pair) => Object.values(pair).includes(item.price.id)),
			);
			if (current && !item) throw new ApiError(503, 'error.billing.unavailable');
			const code = planCodes.find((code) => item && Object.values(prices[code]).includes(item.price.id)) ?? 'starter';
			if (
				item &&
				(item.price.currency !== 'chf' ||
					item.price.recurring?.interval !== (prices[code].yearly === item.price.id ? 'year' : 'month'))
			)
				throw new ApiError(503, 'error.billing.unavailable');
			await tx.updateTable('billingAccounts').set({ status }).where('tenantId', '=', tenantId).execute();
			// Keep previously granted entitlements while Stripe retries payment.
			if (!inGrace) {
				const updated = await tx
					.updateTable('tenants')
					.set((tx) => ({
						plan: code,
						billingCycle: prices[code].yearly === item?.price.id ? 'yearly' : 'monthly',
						trialEndsAt: null,
						enabledModules: current ? [...planFor(code).modules] : [...coreModules],
						updatedAt: this.#services.now(),
						revision: tx('revision', '+', 1),
					}))
					.where('id', '=', tenantId)
					.$if(!current, (q) =>
						q.where((eb) => eb.or([eb('trialEndsAt', 'is', null), eb('trialEndsAt', '<=', this.#services.now())])),
					)
					.executeTakeFirst();
				if (updated.numUpdatedRows) await addRoleTemplates(tx, tenantId);
			}
			await audit(
				tx,
				{ tenantId, actorId: null, action: 'billing.subscription', target: tenantId, meta: { status } },
				null,
			);
		});
	}
}
