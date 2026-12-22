import { mediaLocale, type MediaLocale, type EditorialDetails } from '@clinks/contracts/media-editorial';
import { mediaLanguages } from './languages.ts';

type Text = Pick<EditorialDetails, 'title' | 'instructions' | 'fields'>;
const blank = (): Text => ({ title: '', instructions: '', fields: {} });
/** Visiting an empty language must never mark the draft as changed. */
export class EditorialCopy {
	locale = $state<MediaLocale>('de');
	constructor(
		private draft: () => EditorialDetails,
		locale?: MediaLocale,
	) {
		this.locale = locale ?? this.primary;
	}
	get primary() {
		return mediaLocale.safeParse(this.draft().language.split('-')[0]).data ?? 'de';
	}
	get original() {
		return this.locale === this.primary;
	}
	get text(): Text {
		const d = this.draft();
		return this.original ? d : (d.translations?.[this.locale] ?? blank());
	}
	update(change: Partial<Text>) {
		const d = this.draft();
		if (this.original) Object.assign(d, change);
		else {
			const next = { ...this.text, ...change };
			const translations = { ...d.translations, [this.locale]: next };
			if (!next.title.trim() && !next.instructions.trim() && !Object.values(next.fields).some(Boolean))
				delete translations[this.locale];
			if (Object.keys(translations).length) d.translations = translations;
			else delete d.translations;
		}
	}
	choose(code: MediaLocale, creating: boolean) {
		const d = this.draft();
		if (creating && !d.title.trim() && !d.instructions && !d.translations)
			d.language = mediaLanguages.find((l) => l.split('-')[0] === code) ?? d.language;
		this.locale = code;
	}
}
