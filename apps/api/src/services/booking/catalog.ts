import { vacationBusy } from '@clinks/domain/vacations';
import { webLink, publicRoutes } from '@clinks/contracts/public-links';
import { sql } from 'kysely';
import { inScope, type Tx } from '@clinks/db/scope';
import {
	bookingSettingsView,
	bookingTypeView,
	publicBooking,
	availabilityOverrideView,
} from '@clinks/contracts/booking';
import type { AvailabilityInput } from '@clinks/domain/booking';
import { randomToken } from '../../crypto.ts';
import { pickLocale } from '../../i18n.ts';
import { ApiError } from '../../errors.ts';
import { enforceRateLimit } from '../../rate-limit.ts';
import type { Caller, Services } from '../context.ts';

export const missing = () => new ApiError(404, 'error.ws.not_found');
export const conflict = () => new ApiError(409, 'error.booking.slot_unavailable');
export async function settings(tx: Tx, tenantId: string, create = false) {
	if (create)
		await sql`insert into booking_settings(id,tenant_id,public_token) values(${tenantId},${tenantId},${'_' + randomToken()}) on conflict(tenant_id) do nothing`.execute(
			tx,
		);
	const row = await tx.selectFrom('bookingSettings').selectAll().where('tenantId', '=', tenantId).executeTakeFirst();
	if (!row) throw missing();
	return bookingSettingsView.strip().parse(row);
}
export async function practiceLocale(tx: Tx, tenantId: string) {
	const row = await tx.selectFrom('tenants').select('locale').where('id', '=', tenantId).executeTakeFirstOrThrow();
	return pickLocale(row.locale);
}
export async function therapists(tx: Tx) {
	const rows = await tx
		.selectFrom('memberships')
		.innerJoin('users', 'users.id', 'memberships.userId')
		.select(['memberships.userId', 'users.firstName', 'users.lastName', 'users.avatarColor', 'memberships.jobTitle'])
		.where('memberships.platformAccess', '=', false)
		.where('memberships.status', '=', 'active')
		.orderBy('users.lastName')
		.orderBy('memberships.userId')
		.execute();
	return rows.map(({ firstName, lastName, ...r }) => ({
		...r,
		displayName: [firstName, lastName].filter(Boolean).join(' '),
	}));
}
export async function types(tx: Tx) {
	const [types, assignments] = await Promise.all([
		tx.selectFrom('bookingTypes').selectAll().where('archived', '=', false).orderBy('position').orderBy('id').execute(),
		tx.selectFrom('bookingTypeAssignees').select(['bookingTypeId', 'userId']).orderBy('userId').execute(),
	]);
	return types.map((t) =>
		bookingTypeView
			.strip()
			.parse({ ...t, assigneeIds: assignments.filter((a) => a.bookingTypeId === t.id).map((a) => a.userId) }),
	);
}
export function overrides(tx: Tx, userId?: string) {
	let query = tx.selectFrom('availabilityOverrides').selectAll().orderBy('startsOn');
	if (userId) query = query.where((eb) => eb.or([eb('userId', '=', userId), eb('userId', 'is', null)]));
	return query.execute().then((rows) => rows.map((o) => availabilityOverrideView.strip().parse(o)));
}
export async function inPractice<T>(
	services: Services,
	slug: string,
	caller: Caller,
	work: (tx: Tx, tenantId: string, config: Awaited<ReturnType<typeof settings>>) => Promise<T>,
) {
	await enforceRateLimit(services.limiter, 'booking:' + (caller.ip ?? 'unknown'), 180);
	const route = await services.db
		.selectFrom('auth.bookingPublicRoutes')
		.select('tenantId')
		.where(slug.startsWith('_') ? 'publicToken' : 'slug', '=', slug)
		.where('enabled', '=', true)
		.executeTakeFirst();
	if (!route) throw missing();
	return inScope(services.db, { tenantId: route.tenantId, userId: null }, async (tx) => {
		const s = await settings(tx, route.tenantId);
		const tenant = await tx
			.selectFrom('tenants')
			.select('enabledModules')
			.where('id', '=', route.tenantId)
			.executeTakeFirst();
		if (!s.enabled || !tenant?.enabledModules.includes('physio') || (s.slug !== slug && s.publicToken !== slug))
			throw missing();
		return work(tx, route.tenantId, s);
	});
}
export async function branding(
	tx: Tx,
	tenantId: string,
	config: Awaited<ReturnType<typeof settings>>,
	webOrigin: string,
) {
	const [tenant, staff, offered, rules] = await Promise.all([
		tx
			.selectFrom('tenants')
			.select(['name', 'address', 'brandColor', 'logoDataUrl'])
			.where('id', '=', tenantId)
			.executeTakeFirstOrThrow(),
		therapists(tx),
		types(tx),
		tx.selectFrom('availabilityRules').select('userId').where('bookableOnline', '=', true).distinct().execute(),
	]);
	const scheduled = new Set(rules.map((r) => r.userId)),
		onlineStaff = staff.filter((s) => scheduled.has(s.userId)),
		ids = new Set(onlineStaff.map((s) => s.userId));
	const active = offered
		.filter((t) => t.onlineBookable && (!t.assigneeIds.length || t.assigneeIds.some((id) => ids.has(id))))
		.map((t) => ({ ...t, assigneeIds: t.assigneeIds.filter((id) => ids.has(id)) }));
	const catalog = await tx
		.selectFrom('mediaLibrarySettings')
		.select('id')
		.where('tenantId', '=', tenantId)
		.where('scope', '=', 'physio')
		.where('publicCatalog', '=', true)
		.executeTakeFirst();
	return publicBooking.parse({
		mediaCatalogUrl: catalog ? webLink(webOrigin, publicRoutes.mediaCatalog(tenantId, 'physio')) : undefined,
		practice: { ...config, ...tenant, phone: config.publicPhone },
		bookingTypes: active,
		therapists: onlineStaff.filter((s) =>
			active.some((t) => !t.assigneeIds.length || t.assigneeIds.includes(s.userId)),
		),
	});
}
export async function releaseExpired(tx: Tx, now: Date) {
	await tx
		.deleteFrom('auth.bookingHolds')
		.where('expiresAt', '<', new Date(now.valueOf() - 86400000))
		.execute();
	return tx
		.updateTable('auth.bookingSlotReservations')
		.set({ releasedAt: now })
		.where('releasedAt', 'is', null)
		.where('holdId', 'is not', null)
		.where('expiresAt', '<=', now)
		.execute();
}
export async function vacationSlots(tx: Tx, floor: Date, horizon: Date) {
	const rows = await tx
		.selectFrom('vacation_requests')
		.select(['userId', 'startsOn', 'endsOn', 'startsPm', 'endsAm', 'status'])
		.where('status', '=', 'approved')
		.where('endsOn', '>=', floor.toISOString().slice(0, 10))
		.where('startsOn', '<=', horizon.toISOString().slice(0, 10))
		.execute();
	return vacationBusy(rows);
}
export async function availability(
	tx: Tx,
	config: Awaited<ReturnType<typeof settings>>,
	typeId: string,
	now: Date,
	exclude?: string,
): Promise<AvailabilityInput> {
	const type = await tx
		.selectFrom('bookingTypes')
		.selectAll()
		.where('id', '=', typeId)
		.where('onlineBookable', '=', true)
		.where('archived', '=', false)
		.executeTakeFirst();
	if (!type) throw missing();

	const horizon = new Date(now.valueOf() + (config.maxHorizonDays + 2) * 86400000),
		floor = new Date(now.valueOf() - 86400000);
	const [staff, assigned, rules, changes, appointments, reservations] = await Promise.all([
		therapists(tx),
		tx.selectFrom('bookingTypeAssignees').select('userId').where('bookingTypeId', '=', typeId).execute(),
		tx.selectFrom('availabilityRules').selectAll().where('bookableOnline', '=', true).execute(),
		tx
			.selectFrom('availabilityOverrides')
			.selectAll()
			.where('endsOn', '>=', floor.toISOString().slice(0, 10))
			.where('startsOn', '<=', horizon.toISOString().slice(0, 10))
			.execute(),
		tx
			.selectFrom('appointments')
			.select(['id', 'assigneeId', 'startsAt', 'endsAt'])
			.where('status', '!=', 'cancelled')
			.where('endsAt', '>', floor)
			.where('startsAt', '<', horizon)
			.execute(),
		tx
			.selectFrom('auth.bookingSlotReservations')
			.select(['assigneeId', 'effectiveStart', 'effectiveEnd', 'appointmentId'])
			.where('releasedAt', 'is', null)
			.where((eb) => eb.or([eb('expiresAt', 'is', null), eb('expiresAt', '>', now)]))
			.where('effectiveEnd', '>', floor)
			.where('effectiveStart', '<', horizon)
			.execute(),
	]);
	const assigneeIds = staff
		.filter((s) => !assigned.length || assigned.some((a) => a.userId === s.userId))
		.map((s) => s.userId);
	return {
		now: now.toISOString(),
		settings: config,
		type,
		assigneeIds,
		rules,
		overrides: changes,
		busy: [
			...(await vacationSlots(tx, floor, horizon)),
			...appointments
				.filter((a) => a.id !== exclude)
				.map((a) => ({ assigneeId: a.assigneeId, startsAt: a.startsAt.toISOString(), endsAt: a.endsAt.toISOString() })),
			...reservations
				.filter((r) => r.appointmentId !== exclude)
				.map((r) => ({
					assigneeId: r.assigneeId,
					startsAt: r.effectiveStart.toISOString(),
					endsAt: r.effectiveEnd.toISOString(),
				})),
		],
	};
}
