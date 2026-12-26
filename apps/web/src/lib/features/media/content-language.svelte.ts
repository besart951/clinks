import { PublicBookingLocale } from '../booking/public-locale.svelte';
import type { MediaLocale, ViewerTranslations } from '@clinks/contracts/media-editorial';

export class MediaLanguageState extends PublicBookingLocale {
	content = $derived<MediaLocale>(this.locale === 'en-US' ? 'en' : 'de');
	localize<T extends { title: string; instructions?: string; translations?: ViewerTranslations }>(item: T): T {
		const text = item.translations?.[this.content];
		return text
			? { ...item, title: text.title || item.title, instructions: text.instructions || item.instructions }
			: item;
	}
}
