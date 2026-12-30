import { bookingSlug, type BookingSettingsInput, type BookingSettingsView } from '@clinks/contracts/booking-admin';
import { editableSettings } from './settings-form.ts';

/** The draft and the published settings use the same revision but may contain different text. */
export class BookingSettingsDraft {
	readonly form: BookingSettingsInput;
	slug = $state('');

	constructor(settings: BookingSettingsView) {
		this.form = $state(editableSettings(settings));
		this.slug = settings.slug ?? '';
	}

	get slugError() {
		return this.slug !== '' && !bookingSlug.safeParse(this.slug).success;
	}
	input() {
		return { ...$state.snapshot(this.form), slug: this.slug || null };
	}
	published(settings: BookingSettingsView) {
		this.form.enabled = settings.enabled;
		this.form.revision = settings.revision;
	}
}
