import { newId } from '@clinks/domain/ids';
import { today, addDays } from '@clinks/domain/dates';
import type {
	BookingSettingsView,
	BookingTypeView,
	BookingInboxItem,
	AvailabilityOverrideView,
	AvailabilityRuleInput,
} from '@clinks/contracts/booking-admin';
import type { StorageLike } from './database.ts';

export interface DemoBookingState {
	brand?: {
		name: string;
		logoDataUrl: string | null;
		brandColor: string;
		address: { street: string; houseNumber: string; zip: string; city: string };
		therapists: { userId: string; displayName: string; jobTitle: string; avatarColor: string }[];
	};
	seededTypes: number[];
	settings: BookingSettingsView;
	types: BookingTypeView[];
	rules: Record<string, AvailabilityRuleInput[]>;
	overrides: AvailabilityOverrideView[];
	inbox: BookingInboxItem[];
}
export function defaultWeek(): AvailabilityRuleInput[] {
	return Array.from({ length: 5 }, (_, i) =>
		[
			[480, 720],
			[810, 1080],
		].map(([startMinute, endMinute]) => ({
			weekday: i + 1,
			startMinute,
			endMinute,
			bookableOnline: true,
			validFrom: null,
			validUntil: null,
		})),
	).flat();
}
const starterData = [
	['initial', 45, 'initial'],
	['follow_up', 30, 'general'],
	['complex', 45, 'complex'],
	['series', 30, 'general'],
] as const;
export function starterTypes(t: (key: string) => string): BookingTypeView[] {
	return starterData.map(([key, durationMinutes, service], position) => ({
		id: newId(),
		name: t('ui.ws.booking.seed.' + key),
		description: '',
		service,
		durationMinutes,
		bufferBeforeMinutes: 0,
		bufferAfterMinutes: 0,
		color: 'emerald',
		onlineBookable: true,
		allowSeries: key === 'series',
		maxSeriesCount: key === 'series' ? 6 : 1,
		assigneeIds: [],
		position,
		archived: false,
		revision: 1,
	}));
}

export function newDemoBookingState(
	tenantId: string,
	staffIds: string[],
	t: (key: string) => string,
): DemoBookingState {
	const slug = 'demo-' + tenantId;
	const holiday = addDays(today(), 21);
	return {
		seededTypes: [0, 1],
		settings: {
			enabled: true,
			slug,
			publicToken: newId(),
			publicPhone: '',
			approvalMode: 'instant',
			slotStepMinutes: 15,
			minNoticeMinutes: 240,
			maxHorizonDays: 60,
			cancellationCutoffHours: 24,
			requireBirthday: false,
			canton: 'ZH',
			autoBlockCantonHolidays: true,
			introText: '',
			cancellationPolicyText: '',
			privacyPolicyUrl: '',
			defaultContractTemplateId: null,
			maxOpenBookingsPerEmail: 9,
			notifyEmails: [],
			revision: 1,
		},
		types: starterTypes(t).slice(0, 2),
		rules: Object.fromEntries(staffIds.slice(0, 2).map((id) => [id, defaultWeek()])),
		overrides: [
			{
				id: newId(),
				kind: 'practice_holiday',
				userId: null,
				startsOn: holiday,
				endsOn: holiday,
				startMinute: null,
				endMinute: null,
				label: t('ui.ws.booking.practice_holiday'),
			},
		],
		inbox: [],
	};
}

/** Dedicated tenant partitions for the single-file demo. The production adapter never constructs this store. */
export class DemoBookingStore {
	private memory = new Map<string, DemoBookingState>();
	constructor(private storage: StorageLike | null) {}
	read(tenantId: string): DemoBookingState | null {
		const raw = this.storage?.getItem('clinks.demo.booking.v1.' + tenantId);
		return raw ? (JSON.parse(raw) as DemoBookingState) : structuredClone(this.memory.get(tenantId) ?? null);
	}
	lookup(key: string): string | null {
		const routes = this.storage?.getItem('clinks.demo.booking.routes.v1');
		const entries = routes
			? (JSON.parse(routes) as Record<string, string[]>)
			: Object.fromEntries([...this.memory].map(([id, s]) => [id, [s.settings.slug, s.settings.publicToken]]));
		return Object.entries(entries).find(([, keys]) => keys.includes(key))?.[0] ?? null;
	}
	write(tenantId: string, state: DemoBookingState) {
		if (this.storage) {
			const raw = this.storage.getItem('clinks.demo.booking.routes.v1');
			const routes: Record<string, string[]> = raw ? JSON.parse(raw) : {};
			routes[tenantId] = [state.settings.publicToken, ...(state.settings.slug ? [state.settings.slug] : [])];
			this.storage.setItem('clinks.demo.booking.routes.v1', JSON.stringify(routes));
		}
		if (this.storage) this.storage.setItem('clinks.demo.booking.v1.' + tenantId, JSON.stringify(state));
		else this.memory.set(tenantId, structuredClone(state));
	}
}
