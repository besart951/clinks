import { planCodes } from '@clinks/domain/modules';
import { z } from 'zod';

const price = z.string().regex(/^price_[A-Za-z0-9]+$/u);
const priceBook = z.record(z.enum(planCodes), z.strictObject({ monthly: price, yearly: price })).refine((book) => {
	const ids = Object.values(book).flatMap((entry) => Object.values(entry));
	return new Set(ids).size === ids.length;
});
export type PriceBook = z.infer<typeof priceBook>;

type BillingEnv = { STRIPE_SECRET_KEY?: string; STRIPE_WEBHOOK_SECRET?: string; STRIPE_PRICES?: string };

export function stripeMode(key: string) {
	return /^(?:sk|rk)_(test|live)_[A-Za-z0-9_]+$/u.exec(key)?.[1];
}

/** Shared by the API and preflight. Diagnostics must never contain the supplied key or JSON. */
export function billingConfig(env: BillingEnv) {
	const { STRIPE_SECRET_KEY: key, STRIPE_WEBHOOK_SECRET: secret, STRIPE_PRICES: json } = env;
	if (!key && !secret && !json) return { kind: 'disabled' } as const;
	const mode = key && stripeMode(key);
	if (!key || !mode)
		return { kind: 'invalid', hint: 'STRIPE_SECRET_KEY fehlt oder hat ein ungültiges Format.' } as const;
	if (!secret || !/^whsec_[A-Za-z0-9_]+$/u.test(secret))
		return { kind: 'invalid', hint: 'STRIPE_WEBHOOK_SECRET für den Endpunkt /webhooks/stripe eintragen.' } as const;
	let parsed: unknown;
	try {
		parsed = JSON.parse(json ?? '');
	} catch {
		return { kind: 'invalid', hint: 'STRIPE_PRICES als gültiges JSON eintragen.' } as const;
	}
	const prices = priceBook.safeParse(parsed);
	if (!prices.success)
		return {
			kind: 'invalid',
			hint: 'STRIPE_PRICES braucht je Plan zwei verschiedene Preis-IDs (monthly und yearly). Jede ID darf nur einmal vorkommen.',
		} as const;
	return { kind: 'enabled', key, secret, live: mode === 'live', prices: prices.data } as const;
}
