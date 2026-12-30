import { isoWeekday } from '@clinks/domain/dates';
import type { AvailabilityRuleInput, AvailabilityOverrideView } from '@clinks/contracts/booking-admin';
import type { Workspace } from '#lib/workspace-context.ts';

export interface CalendarBand {
	from: number;
	to: number;
	closed: boolean;
	label: string;
}

export interface Availability {
	rules: Record<string, AvailabilityRuleInput[]>;
	overrides: AvailabilityOverrideView[];
}

export function availabilityBands(
	{ rules, overrides }: Availability,
	t: Workspace['t'],
	date: string,
	user?: string | null,
): CalendarBand[] {
	if (user === null) return [];
	const ids = user ? [user] : Object.keys(rules);
	const result: CalendarBand[] = [];
	for (const id of ids) {
		const exceptions = overrides.filter(
			(o) => (!o.userId || o.userId === id) && o.startsOn <= date && date <= o.endsOn,
		);
		const custom = exceptions.filter((o) => o.kind === 'custom_hours');
		const work = custom.length
			? custom.map((o) => ({ startMinute: o.startMinute ?? 0, endMinute: o.endMinute ?? 1440 }))
			: (rules[id] ?? []).filter(
					(r) =>
						r.bookableOnline &&
						r.weekday === isoWeekday(date) &&
						(!r.validFrom || r.validFrom <= date) &&
						(!r.validUntil || date <= r.validUntil),
				);
		for (const r of work)
			result.push({
				from: r.startMinute,
				to: r.endMinute,
				closed: false,
				label: t('ui.ws.booking.work_hours'),
			});
		for (const o of exceptions.filter((o) => o.kind !== 'custom_hours' && (user || !o.userId)))
			result.push({
				from: o.startMinute ?? 0,
				to: o.endMinute ?? 1440,
				closed: true,
				label: o.label || t('ui.ws.booking.' + o.kind),
			});
	}
	return [...new Map(result.map((b) => [[b.from, b.to, b.closed, b.label].join('/'), b])).values()].sort(
		(a, b) => Number(a.closed) - Number(b.closed),
	);
}
