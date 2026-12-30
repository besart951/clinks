import type { Tx } from '@clinks/db/scope';
import type { MessageHistory } from '@clinks/contracts/messaging/messages';
import { ApiError } from '../../errors.ts';
import { sql } from 'kysely';

/** History and mutation receipts use the same RLS-filtered projection. */
export async function messageHistory(
	tx: Tx,
	tenantId: string,
	userId: string,
	filter: MessageHistory,
	affected?: string,
) {
	const { channel, recipientId, appointmentId, beforeId } = filter;
	if ((channel === 'direct') !== !!recipientId || (channel === 'visit') !== !!appointmentId)
		throw new ApiError(400, 'error.validation');
	let query = tx
		.selectFrom('teamMessages as m')
		.innerJoin('users as u', 'u.id', 'm.authorId')
		.select([
			'm.id',
			'm.authorId',
			'm.recipientId',
			'm.appointmentId',
			'm.body',
			'm.createdAt',
			'm.seen',
			'u.firstName',
			'u.lastName',
		])
		.where('m.tenantId', '=', tenantId);
	if (affected) query = query.where('m.id', '=', affected);
	if (channel === 'team') query = query.where('m.recipientId', 'is', null).where('m.appointmentId', 'is', null);
	if (appointmentId) query = query.where('m.appointmentId', '=', appointmentId).where('m.recipientId', 'is', null);
	if (recipientId)
		query = query
			.where('m.appointmentId', 'is', null)
			.where((eb) =>
				eb.or([
					eb.and([eb('m.authorId', '=', userId), eb('m.recipientId', '=', recipientId)]),
					eb.and([eb('m.authorId', '=', recipientId), eb('m.recipientId', '=', userId)]),
				]),
			);
	// Keep timestamp precision in PostgreSQL. The cursor is itself scoped by RLS.
	if (beforeId)
		query = query.where(
			sql<boolean>`(m.created_at,m.id) < (select created_at,id from team_messages where tenant_id=${tenantId} and id=${beforeId})`,
		);
	const rows = await query.orderBy('m.createdAt', 'desc').orderBy('m.id', 'desc').limit(100).execute();
	return rows.map(({ firstName, lastName, seen, createdAt, ...message }) => ({
		...message,
		author: (firstName + ' ' + lastName).trim(),
		read: seen.includes(userId),
		createdAt: createdAt.toISOString(),
	}));
}
