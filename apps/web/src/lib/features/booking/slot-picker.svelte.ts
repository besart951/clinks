import { addMonths } from '@clinks/domain/dates';
import type { PublicBookingState, PublicTimeSlot } from '@clinks/domain/booking';
import type { PublicBookingRepository } from '#lib/data/booking/public';
import type { PublicLanguage } from '#lib/data/public-language';
import { bookingNotice } from './booking-notice';
export const bookingDay = (iso: string | number) =>
	new Intl.DateTimeFormat('sv-SE', {
		timeZone: 'Europe/Zurich',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
	}).format(new Date(iso));
export function slotKey(s: Pick<PublicTimeSlot, 'assigneeId' | 'startsAt'>) {
	return s.assigneeId + '@' + s.startsAt;
}
export class SlotPicker {
	month = $state(bookingDay(Date.now()).slice(0, 7));
	date = $state('');
	data = $state<PublicBookingState | null>(null);
	loading = $state(false);
	#failure = $state.raw<unknown>(null);
	get error() {
		return bookingNotice(this.#failure, this.t);
	}
	private version = 0;
	constructor(
		private repo: PublicBookingRepository,
		private query: { key: string; typeId: string; staff?: string },
		private t: PublicLanguage['t'],
	) {}
	async load(month = this.month, select = '') {
		const version = ++this.version;
		this.month = month;
		this.loading = true;
		this.#failure = null;
		this.data = null;
		this.date = select;
		try {
			const res = await this.repo.month(this.query.key, this.query.typeId, month, this.query.staff);
			if (version === this.version) this.data = res;
		} catch (e) {
			if (version === this.version) this.#failure = e;
		} finally {
			if (version === this.version) this.loading = false;
		}
	}
	shift(by: number) {
		return this.load(addMonths(this.month + '-01', by).slice(0, 7));
	}
	async next() {
		const day = this.data?.nextAvailableDate;
		if (!day) return;
		if (!day.startsWith(this.month)) await this.load(day.slice(0, 7), day);
		else this.date = day;
	}
	get selected() {
		return this.data?.days.find((d) => d.date === this.date);
	}
}
