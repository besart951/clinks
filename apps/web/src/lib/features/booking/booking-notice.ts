import { BookingRequestError } from '../../data/booking/public.ts';
import { type PublicLanguage } from '../../data/public-language.ts';

/** Resolve the message at render time. A language change must never submit a hold or a code again. */
export function bookingNotice(failure: unknown, t: PublicLanguage['t']): string {
	if (failure === null) return '';
	if (!(failure instanceof BookingRequestError)) return t('error.ws.unavailable');
	const { key, message } = failure;
	if (!key) return message;
	const translated = t(key);
	return translated === key ? message : translated;
}
