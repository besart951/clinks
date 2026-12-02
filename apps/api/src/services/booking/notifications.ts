import { sql } from 'kysely';
import type { Tx } from '@clinks/db/scope';
import type { ProductTranslationKey } from '@clinks/i18n-types';
import { uuid } from '../../crypto.ts';

export function bookingStaff(tx: Tx, tenantId: string, assigned: string[] = []) {
	return tx
		.selectFrom('memberships as m')
		.innerJoin('roles as r', 'r.id', 'm.roleId')
		.innerJoin('users as u', 'u.id', 'm.userId')
		.select(['m.userId', 'u.email', 'u.notificationPreferences', 'r.kind', 'r.permissions'])
		.where('m.tenantId', '=', tenantId)
		.where('m.status', '=', 'active')
		.where('m.platformAccess', '=', false)
		.where((eb) =>
			eb.or([
				eb('r.kind', '=', 'administrator'),
				sql<boolean>`'booking.manage'=any(r.permissions)`,
				sql<boolean>`m.user_id = ANY(${assigned}::uuid[])`,
			]),
		)
		.execute();
}

export async function notifyBookingStaff(
	tx: Tx,
	tenantId: string,
	key: ProductTranslationKey,
	recipients: { userId: string; href: string }[],
) {
	if (!recipients.length) return;
	await tx
		.insertInto('notifications')
		.values(
			recipients.map(({ userId, href }) => ({
				id: uuid(),
				tenantId,
				userId,
				href,
				kind: 'appointment',
				isRead: false,
				message: { key, params: {} },
			})),
		)
		.execute();
}
