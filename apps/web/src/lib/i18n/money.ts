import type { Rappen } from '@clinks/domain/records';

/**
 * A CHF amount as text. `Intl` writes a negative amount in de-CH as «CHF-244.54», which reads like a typo, so the
 * minus goes in front with a space that does not break: «− CHF 244.54».
 */
export function formatMoney(format: Intl.NumberFormat, amount: Rappen): string {
	const text = format.format(Math.abs(amount) / 100);
	return amount < 0 ? `−\u00a0${text}` : text;
}
