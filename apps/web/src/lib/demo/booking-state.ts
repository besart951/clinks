import type { BusyInterval } from '@clinks/domain/booking';
import type { Appointment } from '@clinks/domain/appointments';
import { bookingStarterTypes, type PublicTimeSlot } from '@clinks/domain/booking';
import { newId } from '@clinks/domain/ids';
import { today, addDays } from '@clinks/domain/dates';
import type {
	BookingSettingsView,
	BookingTypeView,
	BookingInboxItem,
	AvailabilityOverrideView,
	AvailabilityRuleInput,
} from '@clinks/contracts/booking-admin';
import type { StorageLike } from '../data/database.ts';

export const publicBookingKey = 'clinks.demo.public-booking.v1';
export type HeldSlots = { tenant: string; typeId: string; slots: PublicTimeSlot[]; expires: number };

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
export function starterTypes(t: (key: string) => string): BookingTypeView[] {
	return bookingStarterTypes.map(({ label, duration: durationMinutes, service, count }, position) => ({
		id: newId(),
		name: t(label),
		description: '',
		service,
		durationMinutes,
		bufferBeforeMinutes: 0,
		bufferAfterMinutes: 0,
		color: 'emerald',
		onlineBookable: true,
		allowSeries: count > 1,
		maxSeriesCount: count,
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
	private away = new Map<string, BusyInterval[]>();
	saveVacations(tenant: string, slots: BusyInterval[]) {
		this.away.set(tenant, slots);
		this.storage?.setItem('clinks.demo.vacations.' + tenant, JSON.stringify(slots));
	}
	vacations(tenant: string): BusyInterval[] {
		const raw = this.storage?.getItem('clinks.demo.vacations.' + tenant);
		return raw ? JSON.parse(raw) : (this.away.get(tenant) ?? []);
	}
	private memory = new Map<string, DemoBookingState>();
	constructor(private storage: StorageLike | null) {}
	read(tenantId: string): DemoBookingState | null {
		const raw = this.storage?.getItem('clinks.demo.booking.v1.' + tenantId);
		return raw ? (JSON.parse(raw) as DemoBookingState) : structuredClone(this.memory.get(tenantId) ?? null);
	}
	reservedDuring(tenant: string, interval: { start: number; end: number }, appointments: readonly Appointment[]) {
		return new Set(
			this.blockedSlots(tenant, appointments)
				.filter((r) => Date.parse(r.start) < interval.end && Date.parse(r.end) > interval.start)
				.map((r) => r.assigneeId),
		);
	}
	blockedSlots(tenant: string, appointments: readonly Appointment[]) {
		const types = this.read(tenant)?.types ?? [];
		const result: { assigneeId: string; start: string; end: string; status: string }[] = [];
		const check = (person: string, typeId: string | undefined, start: string, end: string) => {
			const type = types.find((t) => t.id === typeId);
			result.push({
				assigneeId: person,
				start: new Date(Date.parse(start) - (type?.bufferBeforeMinutes ?? 0) * 60000).toISOString(),
				end: new Date(Date.parse(end) + (type?.bufferAfterMinutes ?? 0) * 60000).toISOString(),
				status: 'planned',
			});
		};
		const raw = this.storage?.getItem(publicBookingKey);
		const holds = raw ? (JSON.parse(raw) as { holds: HeldSlots[] }).holds : [];
		for (const hold of holds) {
			if (hold.tenant !== tenant || hold.expires <= Date.now()) continue;
			for (const slot of hold.slots) check(slot.assigneeId, hold.typeId, slot.startsAt, slot.endsAt);
		}
		for (const row of appointments) {
			if (row.tenantId === tenant && row.bookingSource === 'online' && row.assigneeId && row.status !== 'cancelled')
				check(row.assigneeId, row.bookingTypeId, row.start, row.end);
		}
		return result;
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
