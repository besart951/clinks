import { availabilityWeekInput, type AvailabilityRuleInput } from '@clinks/contracts/booking-admin';
import { minutesToTime, timeToMinutes } from '@clinks/domain/dates';
import { newId } from '@clinks/domain/ids';

/** One time block as edited: the rule plus its times as the time inputs hold them. */
export type WeekRow = AvailabilityRuleInput & { key: string; start: string; end: string };

/** A ready-made week the practice can start from. */
export type WeekTemplate = 'split' | 'full' | 'clear';

export const weekdays = [1, 2, 3, 4, 5, 6, 7] as const;
const workdays = [1, 2, 3, 4, 5] as const;
const templateBlocks = {
	split: [
		[480, 720],
		[780, 1020],
	],
	full: [[480, 1020]],
	clear: [],
} as const satisfies Record<WeekTemplate, readonly (readonly [number, number])[]>;

/** The timeline shows at least 06:00 to 22:00 and widens to the earliest and latest block. */
const axisFrom = 360;
const axisTo = 1320;

function row(rule: AvailabilityRuleInput): WeekRow {
	return {
		...rule,
		key: newId(),
		start: minutesToTime(rule.startMinute),
		end: rule.endMinute === 1440 ? '00:00' : minutesToTime(rule.endMinute),
	};
}

function block(weekday: number, startMinute: number, endMinute: number): WeekRow {
	return row({ weekday, startMinute, endMinute, validFrom: null, validUntil: null, bookableOnline: true });
}

/** Minutes of a time input, or null while it is empty or half typed. */
function minutes(value: string): number | null {
	if (!/^\d{2}:\d{2}$/.test(value)) return null;
	return timeToMinutes(value);
}

/** Settings › Online-Buchung › Wochenplan: the blocks of one person's week, edited before saving. */
export class WeekDraft {
	rows = $state<WeekRow[]>([]);
	/** Blocks of a day switched off, so switching it on again brings them back. */
	#parked = new Map<number, WeekRow[]>();

	constructor(rules: AvailabilityRuleInput[]) {
		this.rows = rules.map(row);
	}

	readonly rules = $derived(
		this.rows.map(({ weekday, start, end, validFrom, validUntil, bookableOnline }) => ({
			weekday,
			startMinute: timeToMinutes(start),
			endMinute: end === '00:00' ? 1440 : timeToMinutes(end),
			validFrom,
			validUntil,
			bookableOnline,
		})),
	);
	readonly valid = $derived(availabilityWeekInput.safeParse({ rules: this.rules }).success);

	/** Each block's span in minutes; a block still being typed counts as nothing. */
	readonly spans = $derived(
		this.rows.map((entry) => {
			const from = minutes(entry.start);
			const to = entry.end === '00:00' ? 1440 : minutes(entry.end);
			return { key: entry.key, weekday: entry.weekday, from, to, valid: from !== null && to !== null && to > from };
		}),
	);
	readonly totalMinutes = $derived(this.spans.reduce((sum, span) => sum + (span.valid ? span.to! - span.from! : 0), 0));
	readonly activeDays = $derived(weekdays.filter((day) => this.rows.some((entry) => entry.weekday === day)).length);
	readonly axis = $derived.by(() => {
		const valid = this.spans.filter((span) => span.valid);
		const from = Math.min(axisFrom, ...valid.map((span) => Math.floor(span.from! / 60) * 60));
		const to = Math.max(axisTo, ...valid.map((span) => Math.ceil(span.to! / 60) * 60));
		return { from, to };
	});

	blocksOf(weekday: number) {
		return this.rows.filter((entry) => entry.weekday === weekday);
	}

	minutesOf(weekday: number) {
		return this.spans.reduce(
			(sum, span) => sum + (span.valid && span.weekday === weekday ? span.to! - span.from! : 0),
			0,
		);
	}

	/** Where a block sits on the timeline, in percent of its width. */
	placement(key: string) {
		const span = this.spans.find((entry) => entry.key === key);
		if (!span?.valid) return null;
		const width = this.axis.to - this.axis.from;
		return { left: ((span.from! - this.axis.from) / width) * 100, width: ((span.to! - span.from!) / width) * 100 };
	}

	/** A new block an hour after the day's last one, four hours long; the first block of a day starts at 08:00. */
	add(weekday: number) {
		const day = this.rules.filter((rule) => rule.weekday === weekday);
		const start = day.length ? Math.min(1380, Math.max(...day.map((rule) => rule.endMinute)) + 60) : 480;
		this.rows.push(block(weekday, start, Math.min(start + 240, 1440)));
	}

	remove(key: string) {
		this.rows = this.rows.filter((entry) => entry.key !== key);
	}

	setActive(weekday: number, on: boolean) {
		if (!on) {
			this.#parked.set(weekday, this.blocksOf(weekday));
			this.rows = this.rows.filter((entry) => entry.weekday !== weekday);
			return;
		}
		const parked = this.#parked.get(weekday);
		this.#parked.delete(weekday);
		if (parked?.length) this.rows = [...this.rows, ...parked];
		else this.add(weekday);
	}

	/** Gives the target days the blocks of `weekday`, replacing what they had. */
	copy(weekday: number, targets: readonly number[]) {
		const source = this.rules.filter((rule) => rule.weekday === weekday);
		const others = targets.filter((day) => day !== weekday);
		this.rows = [
			...this.rows.filter((entry) => !others.includes(entry.weekday)),
			...others.flatMap((day) => source.map((rule) => row({ ...rule, weekday: day }))),
		];
	}

	copyToWorkdays(weekday: number) {
		this.copy(weekday, workdays);
	}

	copyToAll(weekday: number) {
		this.copy(weekday, weekdays);
	}

	apply(template: WeekTemplate) {
		this.#parked.clear();
		this.rows = workdays.flatMap((day) => templateBlocks[template].map(([from, to]) => block(day, from, to)));
	}
}
