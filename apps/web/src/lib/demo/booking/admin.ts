import type { BookingAdminRepository } from '../../data/booking/admin.ts';
import { type RequestContext } from '../../data/repository.ts';
import { type DemoBookingStore } from './state.ts';
import { administration, type BookingDatabase } from './admin-access.ts';
import { configuration, type BookingTemplates } from './admin-configuration.ts';
import { inbox } from './admin-inbox.ts';
import { schedule } from './admin-schedule.ts';

export function demoBookingAdmin(
	db: BookingDatabase,
	ctx: RequestContext,
	store: Pick<DemoBookingStore, 'lookup' | 'read' | 'write'>,
	templates: BookingTemplates,
): BookingAdminRepository {
	const access = administration(db, ctx, store);
	return { ...configuration(access, ctx, store, templates), ...schedule(access, ctx, db), ...inbox(access, ctx, db) };
}
