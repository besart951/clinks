import type { OrderStatus } from '@clinks/contracts/media-orders';

/** Only opaque order and seller references, amount and interval cross the payment boundary. */
export interface CheckoutTerms {
	orderId: string;
	account: string;
	amountRappen: number;
	unit: 'day' | 'month' | 'year';
	units: number;
	returnUrl: string;
	/** When the order stops taking a payment: its checkout page must not outlive it. */
	expiresAt?: Date;
}
export interface PaidPeriod {
	ref: string;
	charge: string;
	from: Date;
	until: Date;
	refunded: boolean;
	receipt: string | null;
}
export interface PaymentSnapshot {
	state: OrderStatus;
	periods: PaidPeriod[];
	subscription: string | null;
}
export interface MediaPaymentGateway {
	create(input: CheckoutTerms): Promise<{ session: string; url: string }>;
	read(input: CheckoutTerms, session: string, now: Date, since?: Date): Promise<PaymentSnapshot>;
	cancel(account: string, subscription: string): Promise<void>;
	event(raw: string, signature: string): { id: string; account: string; ref: string } | null;
}
