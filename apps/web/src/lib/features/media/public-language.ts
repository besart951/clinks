import { createContext } from 'svelte';
import { ApiError } from '../../data/api-error.ts';
import type { PublicBookingLocale } from '../booking/public-locale.svelte';

/** Keep the guest's selection across in-app media routes without putting it in shared links or stored records. */
export const [useMediaLanguage, setMediaLanguage] = createContext<PublicBookingLocale>();

/** Display known access errors in the current language without requesting a new verification code. */
export function mediaNotice(failure: unknown, t: (key: string) => string) {
	if (failure instanceof ApiError) {
		const key = failure.serverCode;
		switch (key) {
			case 'error.ws.invalid_code':
			case 'error.ws.not_found':
			case 'error.invitation_invalid':
			case 'error.invitation_expired':
			case 'error.unauthorized':
			case 'error.forbidden':
			case 'error.media_viewer.address':
			case 'error.rate_limited':
				return t(key);
		}
	}
	return failure instanceof Error ? failure.message : t('error.ws.unavailable');
}
