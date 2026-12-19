import { createContext } from 'svelte';
import type { PublicBookingLocale } from '../booking/public-locale.svelte';

/** Keep the guest's selection across in-app media routes without putting it in shared links or stored records. */
export const [useMediaLanguage, setMediaLanguage] = createContext<PublicBookingLocale>();
