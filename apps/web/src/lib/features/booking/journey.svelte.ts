import type { ConfirmedBooking, HoldInput, PublicBooking } from '@clinks/contracts/booking';
import type { PublicTimeSlot, SeriesSuggestion } from '@clinks/domain/booking';
import { BookingRequestError, type PublicBookingFactory, type PublicBookingRepository } from '#lib/data/public-booking';
import { bookingNotice } from './booking-notice';
import { PublicBookingLocale } from './public-locale.svelte';
import { SlotPicker, slotKey } from './slot-picker.svelte';
export class BookingJourney {
	readonly lang = new PublicBookingLocale();
	repo!: PublicBookingRepository;
	info = $state<PublicBooking | null>(null);
	typeId = $state('');
	staff = $state('');
	step = $state(1);
	picker = $state<SlotPicker | null>(null);
	chosen = $state<PublicTimeSlot[]>([]);
	mode = $state<'single' | 'series' | 'cart'>('single');
	rhythm = $state<'weekly' | 'biweekly'>('weekly');
	count = $state(2);
	suggestions = $state<SeriesSuggestion[]>([]);
	hold = $state<{ holdId: string; expiresAt: string } | null>(null);
	email = $state('');
	resendAt = $state(0);
	receipt = $state<ConfirmedBooking | null>(null);
	expired = $state(false);
	busy = $state(false);
	#failure = $state.raw<unknown>(null);
	get error() {
		return bookingNotice(this.#failure, this.lang.t);
	}
	get invalidCode() {
		return (
			this.step === 4 &&
			this.#failure instanceof BookingRequestError &&
			(this.#failure.key === 'error.ws.invalid_code' || this.#failure.key === 'ui.ws.booking.bad_code')
		);
	}
	clearError() {
		this.#failure = null;
	}
	constructor(
		readonly key: string,
		private initial: URLSearchParams,
		private repository: PublicBookingFactory,
	) {}
	get type() {
		return this.info?.bookingTypes.find((t) => t.id === this.typeId);
	}
	get staffList() {
		return (
			this.info?.therapists.filter((p) => !this.type?.assigneeIds.length || this.type.assigneeIds.includes(p.userId)) ??
			[]
		);
	}
	async action(fn: () => Promise<void>) {
		if (this.busy) return;
		this.busy = true;
		this.clearError();
		try {
			await fn();
		} catch (e) {
			this.#failure = e;
			if (e instanceof BookingRequestError && e.status === 410) this.expired = true;
		} finally {
			this.busy = false;
		}
	}
	async load() {
		await this.action(async () => {
			this.repo = await this.repository({ t: this.lang.t, locale: () => this.lang.locale });
			this.info = await this.repo.details(this.key);
			this.typeId =
				this.info.bookingTypes.find((t) => t.id === this.initial.get('type'))?.id ??
				this.info.bookingTypes[0]?.id ??
				'';
			this.staff = this.staffList.find((p) => p.userId === this.initial.get('staff'))?.userId ?? '';
			if (
				this.type &&
				((this.info.bookingTypes.length === 1 && this.staffList.length <= 1) ||
					(this.typeId === this.initial.get('type') && this.staff))
			)
				await this.dates();
		});
	}
	async dates() {
		if (!this.type) return;
		this.step = 2;
		this.expired = false;
		this.hold = null;
		this.clearError();
		this.chosen = [];
		this.suggestions = [];
		this.mode = 'single';
		this.picker = new SlotPicker(
			this.repo,
			{ key: this.key, typeId: this.typeId, staff: this.staff || undefined },
			this.lang.t,
		);
		await this.picker.load();
	}
	changeType(id: string) {
		this.typeId = id;
		this.staff = '';
	}
	changeMode(mode: typeof this.mode) {
		this.mode = mode;
		this.chosen = [];
		this.suggestions = [];
	}
	async pick(slot: PublicTimeSlot) {
		if (this.mode === 'series') {
			await this.action(async () => {
				this.suggestions = await this.repo.series(this.key, {
					typeId: this.typeId,
					first: { assigneeId: slot.assigneeId, startsAt: slot.startsAt },
					count: this.count,
					rhythm: this.rhythm,
				});
				this.chosen = this.suggestions.filter((s) => !s.alternative).map((s) => s.slot);
			});
		} else if (this.mode === 'single') this.chosen = [slot];
		else if (
			!this.chosen.some((s) => slotKey(s) === slotKey(slot)) &&
			this.chosen.length < (this.type?.maxSeriesCount ?? 1)
		)
			this.chosen.push(slot);
	}
	get canContinue() {
		return this.mode === 'single'
			? this.chosen.length === 1
			: this.mode === 'series'
				? this.chosen.length === this.count
				: this.chosen.length >= 2;
	}
	async reserve(patient: Omit<HoldInput, 'slots' | 'typeId'>) {
		await this.action(async () => {
			this.hold = await this.repo.hold(this.key, {
				...patient,
				typeId: this.typeId,
				slots: this.chosen.map(({ assigneeId, startsAt }) => ({ assigneeId, startsAt })),
			});
			this.email = patient.email;
			this.resendAt = Date.now() + 60000;
			this.expired = false;
			this.step = 4;
		});
	}
	async resend() {
		if (this.hold)
			await this.action(async () => {
				await this.repo.resend(this.key, this.hold!.holdId);
				this.resendAt = Date.now() + 60000;
			});
	}
	async confirm(code: string) {
		if (this.hold)
			await this.action(async () => {
				this.receipt = await this.repo.confirm(this.key, this.hold!.holdId, code);
			});
	}
}
