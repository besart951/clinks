import type { BookingSettingsInput, BookingSettingsView } from '@clinks/contracts/booking-admin';

/** The settings the practice edits: everything but the public token, which the server issues. */
export function editableSettings(settings: BookingSettingsView): BookingSettingsInput {
	const { publicToken, ...editable } = settings;
	void publicToken;
	return editable;
}
