import type { VisitRuleChange } from '@clinks/contracts/visit-rules';
import type { Appointment } from '@clinks/domain/appointments';
import type { VisitNeed } from '@clinks/domain/care';
import { addDays, isoWeekday, startOfWeek, timeToMinutes } from '@clinks/domain/dates';
import type { CalendarDate } from '@clinks/domain/records';
import { findPlacement, type TourDay } from '@clinks/domain/tour-slots';
import { visitPreview, type Assignment } from '@clinks/domain/visit-rules';
import { calendarDatesIn } from '@clinks/domain/zoned-day';
import { SvelteMap } from 'svelte/reactivity';
import type { TourRepository } from '../../data/spitex/capacity.ts';
import { visitClock } from './visit-plan.ts';

export interface SeriesSource {
	visit: Appointment;
	need: VisitNeed;
	/** Every visit of the series. */
	rows: Appointment[];
}
type Item = ReturnType<typeof visitPreview<Appointment>>[number];

/** Left out, taken over by the person, not free or without confirmed hours that week (stays open), or not checked yet. */
export type SeriesDayState = 'skipped' | 'ready' | 'blocked' | 'unclear' | 'unchecked';

const weeksShown = 5;

/** Repeats one person's assignment over the visits of a series: the rhythm, the days it meets and who is free then. */
export class VisitSeriesModel {
	userId = $state('');
	unit = $state<'days' | 'weeks'>('weeks');
	interval = $state(1);
	weekdays = $state<number[]>([]);
	until = $state('');
	/** The first day the rule applies to: the visit's own, or its next weekday when that has passed. */
	from: CalendarDate = '';
	/** The weekdays the series has visits on. */
	choices: number[] = [];
	#firstWeek = $state<CalendarDate>('');
	/** Days switched on or off by hand; the others follow `visitPreview`, which leaves out changed visits. */
	readonly #chosen = new SvelteMap<Appointment['id'], boolean>();
	/** Who is free on a day; null when the check failed. */
	readonly #days = new SvelteMap<CalendarDate, TourDay | null>();
	readonly #asked = new Set<CalendarDate>();
	readonly #source: () => SeriesSource;
	readonly #capacity: Pick<TourRepository, 'slots'>;
	readonly #dayOf: (value: string) => CalendarDate;
	readonly #clock: Intl.DateTimeFormat;
	readonly #today: CalendarDate;

	constructor(capacity: Pick<TourRepository, 'slots'>, source: () => SeriesSource, timeZone: string) {
		this.#capacity = capacity;
		this.#source = source;
		this.#dayOf = calendarDatesIn(timeZone);
		this.#clock = visitClock(timeZone);
		this.#today = this.#dayOf(new Date().toISOString());
		const { visit, need } = source();
		const date = visit.visitOrigin?.date ?? this.#dayOf(visit.start);
		const weekday = isoWeekday(date);
		this.from = date < this.#today ? addDays(this.#today, (weekday + 7 - isoWeekday(this.#today)) % 7) : date;
		this.choices = need.intervalDays ? [1, 2, 3, 4, 5, 6, 7] : [...new Set([...need.weekdays, weekday])].sort();
		this.weekdays = [weekday];
		this.userId = visit.assigneeId ?? '';
		this.#firstWeek = startOfWeek(this.from);
		void this.check();
	}

	readonly valid = $derived(
		Number.isInteger(this.interval) &&
			this.interval > 0 &&
			(this.unit === 'days' || this.weekdays.length > 0) &&
			(!this.until || this.until >= this.from),
	);
	readonly action = $derived.by((): Assignment => ({
		kind: 'assign',
		from: this.from,
		userId: this.userId,
		unit: this.unit,
		interval: this.interval,
		...(this.unit === 'weeks' ? { days: [...this.weekdays].sort() } : {}),
		until: this.until || null,
	}));
	readonly items = $derived.by(() =>
		this.valid ? visitPreview(this.#source().rows, this.action, this.#dayOf, this.#today) : [],
	);
	readonly #byDate = $derived(Map.groupBy(this.items, (item) => item.date));
	readonly selected = $derived(this.items.filter((item) => this.#included(item)));
	/** The visits that stay open although they are selected, as far as the days were checked. */
	readonly open = $derived(this.selected.filter((item) => ['blocked', 'unclear'].includes(this.#state(item))).length);
	/** What saving assigns. */
	readonly assignable = $derived(this.selected.length - this.open);
	readonly dates = $derived(Array.from({ length: weeksShown * 7 }, (_, index) => addDays(this.#firstWeek, index)));
	readonly canGoBack = $derived(this.#firstWeek > startOfWeek(this.from));
	readonly canGoOn = $derived((this.items.at(-1)?.date ?? '') > this.dates.at(-1)!);

	itemsOn(date: CalendarDate) {
		return this.#byDate.get(date) ?? [];
	}

	stateOn(date: CalendarDate): SeriesDayState | null {
		const states = this.itemsOn(date).map((item) => this.#state(item));
		return (
			(['blocked', 'unclear', 'unchecked', 'ready', 'skipped'] as const).find((state) => states.includes(state)) ?? null
		);
	}

	/** Leaves the visits of a day out of the series, or takes them in again. */
	toggle(date: CalendarDate) {
		const include = this.stateOn(date) === 'skipped';
		for (const { row } of this.itemsOn(date)) this.#chosen.set(row.id, include);
	}

	toggleWeekday(day: number) {
		this.weekdays = this.weekdays.includes(day)
			? this.weekdays.filter((candidate) => candidate !== day)
			: [...this.weekdays, day];
		void this.check();
	}

	setRhythm(rhythm: Partial<Pick<VisitSeriesModel, 'unit' | 'interval' | 'until'>>) {
		Object.assign(this, rhythm);
		void this.check();
	}

	page(direction: 1 | -1) {
		this.#firstWeek = addDays(this.#firstWeek, direction * weeksShown * 7);
		void this.check();
	}

	/** Asks who is free on the days on show, a few at a time; each answer covers everyone, so a new person needs none. */
	async check() {
		const wanted = new Set(this.dates.flatMap((date) => this.itemsOn(date).map(({ row }) => this.#dayOf(row.start))));
		const missing = [...wanted].filter((date) => !this.#days.get(date) && !this.#asked.has(date));
		for (const date of missing) this.#asked.add(date);
		for (let index = 0; index < missing.length; index += 4) {
			await Promise.all(
				missing.slice(index, index + 4).map(async (date) => {
					this.#days.set(date, await this.#capacity.slots(date).catch(() => null));
					this.#asked.delete(date);
				}),
			);
		}
	}

	change(): VisitRuleChange {
		return {
			revision: this.#source().need.revision,
			action: this.action,
			visits: this.items.map((item) => ({
				id: item.row.id,
				revision: item.row.revision,
				include: this.#included(item),
			})),
		};
	}

	#included(item: Item) {
		return this.#chosen.get(item.row.id) ?? !item.review;
	}

	#state(item: Item): SeriesDayState {
		if (!this.#included(item)) return 'skipped';
		if (!this.userId) return 'unchecked';
		if (item.row.assigneeId === this.userId) return 'ready';
		const day = this.#days.get(this.#dayOf(item.row.start));
		if (!day) return 'unchecked';
		const target = timeToMinutes(this.#clock.format(new Date(item.row.start)));
		if (!findPlacement([item.row], target, this.userId, day)) return 'blocked';
		// One visit can go to a person without confirmed hours, a rule only assigns within confirmed ones.
		return day.people.some((person) => person.userId === this.userId && person.confirmed) ? 'ready' : 'unclear';
	}
}
