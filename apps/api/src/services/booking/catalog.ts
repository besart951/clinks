import { availabilityOverrideView, bookingSettingsView, bookingTypeView } from '@clinks/contracts/booking';
import { type Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import { randomToken } from '../../crypto.ts';
import { pickLocale } from '../../i18n.ts';
import { missing } from './booking-errors.ts';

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
	const byType = Map.groupBy(assignments, (a) => a.bookingTypeId);
	return types.map((t) =>
		bookingTypeView.strip().parse({ ...t, assigneeIds: (byType.get(t.id) ?? []).map((a) => a.userId) }),
	);
}
export function overrides(tx: Tx, userId?: string) {
	let query = tx.selectFrom('availabilityOverrides').selectAll().orderBy('startsOn');
	if (userId) query = query.where((eb) => eb.or([eb('userId', '=', userId), eb('userId', 'is', null)]));
	return query.execute().then((rows) => rows.map((o) => availabilityOverrideView.strip().parse(o)));
}
