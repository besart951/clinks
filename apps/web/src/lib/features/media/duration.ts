import type { Locale } from '@clinks/i18n-types/catalog';

const formatters = new Map<Locale, Intl.DurationFormat>();

/** The public catalog returns whole seconds, including playlist repeats and pauses. */
export function mediaDuration(total: number, locale: Locale): string {
	const hours = Math.floor(total / 3600);
	const minutes = Math.floor(total / 60) % 60;
	const seconds = total % 60;
	if (typeof Intl.DurationFormat !== 'function') {
		const clock = [minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':');
		return hours ? hours + ':' + clock : clock;
	}
	let formatter = formatters.get(locale);
	if (!formatter) {
		formatter = new Intl.DurationFormat(locale, { style: 'digital', hoursDisplay: 'auto' });
		formatters.set(locale, formatter);
	}
	return formatter.format({ hours, minutes, seconds });
}
