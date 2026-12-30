import type { TenantId } from '@clinks/domain/ids';
import type { ReserveSnapshot } from '@clinks/domain/spitex-reserve';
import { suggestStaff, visitPeriod, visitWeeks } from '@clinks/domain/spitex-suggestions';
import type { TableReader } from '../../data/database.ts';
import type { DemoBookingStore } from '../booking/state.ts';
import { demoWeek } from './duty-week.ts';

/** A moved visit must not occupy its own proposed slot. Active bookings still block it. */
export function available(
	db: TableReader,
	bookings: Pick<DemoBookingStore, 'reservedDuring'> | undefined,
	current: ReserveSnapshot,
	slot: { tenantId: TenantId; timeZone: string; start: string; end: string; excludeId?: string },
) {
	const { tenantId, timeZone, start, end, excludeId } = slot;
	const period = visitPeriod(start, end, timeZone);
	const plans = [];
	for (const week of visitWeeks(period)) {
		const plan = demoWeek(db, tenantId, week);
		if (!plan.people.some((p) => p.windows.length)) return [];
		plans.push(plan);
	}
	const visits = db.table('appointments').filter((a) => a.tenantId === tenantId && a.id !== excludeId);
	const reserved = bookings?.reservedDuring(tenantId, period, visits);
	return suggestStaff(current, period, plans, visits).filter((p) => !reserved?.has(p.userId));
}
