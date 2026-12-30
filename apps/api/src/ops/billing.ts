import { plans, priceFor } from '@clinks/domain/plans';
import Stripe from 'stripe';
import type { PriceBook } from '../billing-config.ts';
import { billingConfig } from '../billing-config.ts';
import type { Settings } from './env.ts';
import type { Check } from './result.ts';

export const billingGroup = 'Zahlungen (Stripe)';

/** No balance access. Never pass provider errors through to the operator log. */
export async function checkPrices(stripe: Stripe, prices: PriceBook, live: boolean): Promise<Check[]> {
	const checks: Check[] = [];
	const products = new Set<string>();
	for (const plan of plans) {
		let productId: string | undefined;
		for (const cycle of ['monthly', 'yearly'] as const) {
			const id = prices[plan.code][cycle];
			const interval = cycle === 'monthly' ? 'month' : 'year';
			const amount = priceFor(plan, 1, cycle);
			const text = `${plan.code} · CHF ${(amount / 100).toFixed(2)} pro Sitz und ${cycle === 'monthly' ? 'Monat' : 'Jahr'}`;
			let price: Stripe.Price;
			try {
				price = await stripe.prices.retrieve(id, { expand: ['product'] });
			} catch {
				checks.push({
					group: billingGroup,
					status: 'fail',
					text,
					hint: 'Preis nicht abrufbar. Umgebung, ID und Leserechte für Preise und Produkte prüfen.',
				});
				continue;
			}
			const product = price.product;
			const valid =
				price.id === id &&
				price.livemode === live &&
				price.active &&
				price.currency === 'chf' &&
				price.unit_amount === amount &&
				price.billing_scheme === 'per_unit' &&
				!price.transform_quantity &&
				price.recurring?.interval === interval &&
				price.recurring.interval_count === 1 &&
				price.recurring.usage_type === 'licensed';
			let hint;
			if (!valid) hint = 'Aktiven CHF-Sitzpreis, Betrag, Intervall und Umgebung prüfen.';
			else if (typeof product === 'string' || product.deleted || !product.active)
				hint = 'Das zugehörige Produkt muss aktiv und lesbar sein.';
			else if (productId ? productId !== product.id : products.has(product.id))
				hint = 'Pro Plan ein eigenes Produkt mit Monats- und Jahrespreis verwenden.';
			else {
				productId = product.id;
				products.add(product.id);
			}
			checks.push({ group: billingGroup, text, ...(hint ? { status: 'fail', hint } : { status: 'ok' }) });
		}
	}
	return checks;
}

export async function checkBilling(checks: Check[], api: Settings) {
	const billing = billingConfig(api);
	if (billing.kind === 'enabled') {
		const stripe = new Stripe(billing.key, { timeout: 10000, maxNetworkRetries: 0 });
		checks.push(...(await checkPrices(stripe, billing.prices, billing.live)));
	}
}
