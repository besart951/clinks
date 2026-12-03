import { isoWeekday } from '@clinks/domain/dates';
import type { AvailabilityRuleInput, AvailabilityOverrideView } from '@clinks/contracts/booking-admin';
import type { Workspace } from '#lib/workspace.svelte';

export interface CalendarBand {
	from: number;
	to: number;
	closed: boolean;
	label: string;
}
export class CalendarBookingHours {
	private rules = $state<Record<string, AvailabilityRuleInput[]>>({});
	private overrides = $state<AvailabilityOverrideView[]>([]);
	count = $state(0);
	constructor(private readonly workspace: Workspace) {}
	async load() {
		const workspace = this.workspace;
		if (
			!workspace.session.hasModule('physio') ||
			(!workspace.session.can('calendar.write') && !workspace.session.can('booking.manage'))
		)
			return;
		const manager = workspace.session.can('booking.manage');
		const [overrides, staff, inbox] = await Promise.all([
			workspace.booking.overrides(),
			manager ? workspace.booking.therapists() : Promise.resolve([]),
			manager ? workspace.booking.inbox() : Promise.resolve([]),
		]);
		const entries = manager
			? await Promise.all(staff.map(async (p) => [p.userId, await workspace.booking.rules(p.userId)] as const))
			: [[workspace.session.user!.id, await workspace.booking.rules('me')] as const];
		this.rules = Object.fromEntries(entries);
		this.overrides = overrides;
		this.count = inbox.length;
	}
	bands(date: string, user?: string | null): CalendarBand[] {
		if (user === null) return [];
		const ids = user ? [user] : Object.keys(this.rules);
		const result: CalendarBand[] = [];
		for (const id of ids) {
			const exceptions = this.overrides.filter(
				(o) => (!o.userId || o.userId === id) && o.startsOn <= date && date <= o.endsOn,
			);
			const custom = exceptions.filter((o) => o.kind === 'custom_hours');
			const work = custom.length
				? custom.map((o) => ({ startMinute: o.startMinute ?? 0, endMinute: o.endMinute ?? 1440 }))
				: (this.rules[id] ?? []).filter(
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
					label: this.workspace.t('ui.ws.booking.work_hours'),
				});
			for (const o of exceptions.filter((o) => o.kind !== 'custom_hours' && (user || !o.userId)))
				result.push({
					from: o.startMinute ?? 0,
					to: o.endMinute ?? 1440,
					closed: true,
					label: o.label || this.workspace.t('ui.ws.booking.' + o.kind),
				});
		}
		return [...new Map(result.map((b) => [[b.from, b.to, b.closed, b.label].join('/'), b])).values()].sort(
			(a, b) => Number(a.closed) - Number(b.closed),
		);
	}
}
