/** Swiss healthcare billing channel modes. */
export const billingModes = ['tiers_garant', 'tiers_payant'] as const;
export type BillingMode = (typeof billingModes)[number];

export function isBillingMode(value: unknown): value is BillingMode {
	return typeof value === 'string' && (billingModes as readonly string[]).includes(value);
}
