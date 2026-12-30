import type { CheckoutRequest } from '@clinks/contracts/billing';

type Link = { url: string };

export interface SubscriptionCheckout {
	createCustomer(tenantId: string): Promise<string>;
	portal(customer: string, returnUrl: string): Promise<Link>;
	hasOpenSubscription(customer: string): Promise<boolean>;
	checkout(
		order: CheckoutRequest & { tenantId: string; customer: string; returnUrl: string; seats: number },
	): Promise<Link>;
}

/** The provider verifies the signature and customer metadata. Only the local account can authorize the change. */
export type SubscriptionEvent = { id: string; tenantId: string; customer: string };
export type SubscriptionState = { status: string; inGrace: boolean; current: CheckoutRequest | null };

export interface SubscriptionUpdates {
	event(raw: string, signature: string): Promise<SubscriptionEvent | null>;
	read(customer: string): Promise<SubscriptionState>;
}

export type Billing = SubscriptionCheckout & SubscriptionUpdates;
