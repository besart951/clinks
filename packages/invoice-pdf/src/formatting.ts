import { type PdfLabel } from './labels.ts';

export type Formatters = ReturnType<typeof formatters>;

export function formatters(locale: string) {
	const date = new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
	const number = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	const quantity = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
	return {
		date: (value: string) => date.format(new Date(`${value.slice(0, 10)}T00:00:00Z`)),
		money: (rappen: number) => number.format(rappen / 100),
		quantity: (value: number) => quantity.format(value),
		percent: (basisPoints: number) => `${quantity.format(basisPoints / 100)} %`,
	};
}

export type Label = (key: PdfLabel, params?: Record<string, string | number>) => string;
