import type {
	BookingSettingsInput,
	BookingSettingsView,
	BookingTherapist,
	BookingTypeInput,
	BookingTypeView,
	AvailabilityRuleInput,
	AvailabilityOverrideInput,
	AvailabilityOverrideView,
	BookingConflict,
	BookingInboxItem,
} from '@clinks/contracts/booking-admin';
import type { ApiRequests } from '../http.ts';

export interface BookingConfiguration {
	settings(): Promise<BookingSettingsView>;
	saveSettings(input: BookingSettingsInput): Promise<BookingSettingsView>;
	therapists(): Promise<BookingTherapist[]>;
	contractTemplates(): Promise<{ id: string; title: string }[]>;
	types(): Promise<BookingTypeView[]>;
	saveType(input: BookingTypeInput, previous?: BookingTypeView): Promise<BookingTypeView>;
	archiveType(id: string): Promise<void>;
	seedTypes(): Promise<BookingTypeView[]>;
}

export interface BookingSchedule {
	rules(userId: string): Promise<AvailabilityRuleInput[]>;
	saveRules(userId: string, rules: AvailabilityRuleInput[]): Promise<void>;
	overrides(): Promise<AvailabilityOverrideView[]>;
	saveOverride(
		input: AvailabilityOverrideInput,
		confirmConflicts: boolean,
	): Promise<{ override: AvailabilityOverrideView | null; conflicts: BookingConflict[] }>;
	removeOverride(id: string): Promise<void>;
	importHolidays(canton: NonNullable<BookingSettingsInput['canton']>, year: number): Promise<void>;
}

export interface BookingInbox {
	inbox(): Promise<BookingInboxItem[]>;
	decide(id: string, approve: boolean, note: string): Promise<void>;
}

export type BookingAdminRepository = BookingConfiguration & BookingSchedule & BookingInbox;

export function remoteBookingAdmin(api: ApiRequests): BookingAdminRepository {
	const id = encodeURIComponent;
	return {
		settings: () => api.request('GET', '/booking/settings'),
		saveSettings: (input) => api.request('PUT', '/booking/settings', input),
		therapists: () => api.request('GET', '/booking/therapists'),
		contractTemplates: () => api.request('GET', '/booking/contract-templates'),
		types: () => api.request('GET', '/booking/types'),
		saveType: (input, previous) =>
			previous
				? api.request('PATCH', '/booking/types/' + id(previous.id), { ...input, revision: previous.revision })
				: api.request('POST', '/booking/types', input),
		archiveType: (key) => api.request('DELETE', '/booking/types/' + id(key)),
		seedTypes: () => api.request('POST', '/booking/types/seed-physio', {}),
		rules: (user) => api.request('GET', '/booking/availability/' + id(user)),
		saveRules: (user, rules) => api.request('PUT', '/booking/availability/' + id(user), { rules }),
		overrides: () => api.request('GET', '/booking/overrides'),
		saveOverride: (input, confirmConflicts) =>
			api.request('POST', '/booking/overrides', { ...input, confirmConflicts }),
		removeOverride: (key) => api.request('DELETE', '/booking/overrides/' + id(key)),
		importHolidays: (canton, year) => api.request('POST', '/booking/overrides/import-holidays', { canton, year }),
		inbox: () => api.request('GET', '/booking/inbox'),
		decide: (key, approve, note) =>
			api.request('POST', '/booking/inbox/' + id(key) + (approve ? '/approve' : '/decline'), { note }),
	};
}
