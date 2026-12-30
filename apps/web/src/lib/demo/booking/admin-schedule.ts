import { availabilityOverrideInput, availabilityWeekInput } from '@clinks/contracts/booking-admin';
import { detectOverrideConflicts } from '@clinks/domain/availability';
import { newId } from '@clinks/domain/ids';
import { swissPublicHolidays } from '@clinks/domain/swiss-holidays';
import type { BookingSchedule } from '../../data/booking/admin.ts';
import { type RequestContext } from '../../data/repository.ts';
import { mockError } from '../repository.ts';
import type { AdminAccess, BookingDatabase } from './admin-access.ts';
export function schedule(
	{ withState, member }: Pick<AdminAccess, 'withState' | 'member'>,
	ctx: RequestContext,
	db: Pick<BookingDatabase, 'table'>,
): BookingSchedule {
	function appointments(tenant: string) {
		const names = new Map(
			db
				.table('parties')
				.filter((p) => p.tenantId === tenant)
				.map((p) => [p.id, p.displayName]),
		);
		return db
			.table('appointments')
			.filter((a) => a.tenantId === tenant && a.status !== 'cancelled')
			.map((a) => ({
				id: a.id,
				assigneeId: a.assigneeId,
				startsAt: a.start,
				endsAt: a.end,
				status: a.status,
				patientName: a.partyId ? (names.get(a.partyId) ?? '') : '',
			}));
	}
	return {
		rules: (user) =>
			withState(
				user === 'me' ? 'calendar.write' : 'booking.manage',
				(s, t, actor) => s.rules[member(t, user, actor)] ?? [],
			),
		saveRules: (user, rules) =>
			withState(
				user === 'me' ? 'calendar.write' : 'booking.manage',
				(s, t, actor) => {
					s.rules[member(t, user, actor)] = availabilityWeekInput.parse({ rules }).rules;
				},
				'save',
			),

		overrides: () =>
			withState('calendar.write', (s, _tenant, actor, manager) =>
				s.overrides.filter((o) => manager || o.userId === null || o.userId === actor),
			),
		saveOverride: (input, confirm) =>
			withState(
				'calendar.write',
				(s, t, actor, manager) => {
					const o = availabilityOverrideInput.parse(input);
					if (o.userId !== actor && !manager) throw mockError(ctx, 'forbidden', 'error.forbidden');
					if (o.userId) member(t, o.userId, actor);
					const conflicts = detectOverrideConflicts(o, appointments(t));
					if (conflicts.length && !confirm) return { override: null, conflicts };
					const override = { ...o, id: newId() };
					s.overrides.push(override);
					return { override, conflicts };
				},
				'save',
			),

		removeOverride: (id) =>
			withState(
				'calendar.write',
				(s, _tenant, actor, manager) => {
					const o = s.overrides.find((item) => item.id === id);
					if (!o) return;
					if (!manager && o.userId !== actor) throw mockError(ctx, 'forbidden', 'error.forbidden');
					s.overrides = s.overrides.filter((x) => x.id !== id);
				},
				'save',
			),
		importHolidays: (canton, year) =>
			withState(
				'booking.manage',
				(s) => {
					for (const h of swissPublicHolidays(canton, year))
						if (
							!s.overrides.some(
								(x) =>
									x.kind === 'public_holiday' &&
									x.userId === null &&
									x.startMinute === null &&
									x.startsOn <= h.date &&
									x.endsOn >= h.date,
							)
						)
							s.overrides.push({
								id: newId(),
								kind: 'public_holiday',
								startsOn: h.date,
								endsOn: h.date,
								userId: null,
								startMinute: null,
								endMinute: null,
								label: h.label,
							});
				},
				'save',
			),
	};
}
