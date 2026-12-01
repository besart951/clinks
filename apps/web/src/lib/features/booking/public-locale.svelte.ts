import { bundleFor, defaultLocale, interpolate, type Locale } from '@clinks/i18n-types/catalog';
export class PublicBookingLocale {
	locale = $state<Locale>(defaultLocale);
	private bundle = $derived(bundleFor(this.locale));
	t = (key: string, params: Record<string, string | number> = {}) => interpolate(this.bundle.get(key) ?? key, params);
	day(value: string, options: Intl.DateTimeFormatOptions = { dateStyle: 'long' }) {
		return new Intl.DateTimeFormat(this.locale, { ...options, timeZone: 'Europe/Zurich' }).format(
			new Date(value.length === 10 ? value + 'T12:00:00Z' : value),
		);
	}
	time(value: string) {
		return this.day(value, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
	}
}
