import type { BookingAdminRepository } from '../../data/booking/admin.ts';
import { bookingScope, type BookingAccess } from './access.ts';
import { availabilityBands, type Availability, type CalendarBand } from './availability-bands.ts';
export type { CalendarBand };

type CalendarAvailabilityContext = BookingAccess & {
	readonly booking: Pick<BookingAdminRepository, 'inbox' | 'overrides' | 'rules' | 'therapists'>;
};

type Snapshot = Availability & { count: number; active: () => boolean };

export class CalendarBookingHours {
	#snapshot = $state.raw<Snapshot | null>(null);
	#request = 0;
	constructor(private readonly workspace: CalendarAvailabilityContext) {}

	get count() {
		return this.#snapshot?.active() ? this.#snapshot.count : 0;
	}

	async load(signal?: AbortSignal) {
		const workspace = this.workspace;
		const request = ++this.#request;
		const scope = bookingScope(workspace);
		if (!scope || signal?.aborted) {
			this.#snapshot = null;
			return;
		}
		const { active, manager } = scope;
		const current = () => !signal?.aborted && this.#request === request && active();
		const [overrides, staff, inbox] = await Promise.all([
			workspace.booking.overrides(),
			manager ? workspace.booking.therapists() : Promise.resolve([]),
			manager ? workspace.booking.inbox() : Promise.resolve([]),
		]);
		if (!current()) return;
		const entries = manager
			? await Promise.all(staff.map(async (p) => [p.userId, await workspace.booking.rules(p.userId)] as const))
			: [[scope.userId, await workspace.booking.rules('me')] as const];

		if (current()) this.#snapshot = { active, rules: Object.fromEntries(entries), overrides, count: inbox.length };
	}
	bands(date: string, user?: string | null): CalendarBand[] {
		return this.#snapshot?.active() ? availabilityBands(this.#snapshot, this.workspace.t, date, user) : [];
	}
}
