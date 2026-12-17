import { inScope, type Tx } from '@clinks/db/scope';
import type { MessageInput, MessageHistory } from '@clinks/contracts/auth';
import type { AccessClaims } from '../tokens.ts';
import { ApiError, forbidden } from '../errors.ts';
import type { Caller, Services } from './context.ts';
import { audit } from './audit.ts';
import { sql } from 'kysely';

async function member(tx: Tx, tenant: string, user: string) {
	const row = await tx
		.selectFrom('memberships')
		.select('id')
		.where('tenantId', '=', tenant)
		.where('userId', '=', user)
		.where('status', '=', 'active')
		.where('platformAccess', '=', false)
		.executeTakeFirst();
	if (!row) throw forbidden();
}
export function teamMessages(
	services: Services,
	claims: AccessClaims,
	caller: Caller,
	input?: MessageInput | { readId: string },
	filter: MessageHistory = {},
) {
	const tenantId = claims.tenant_id,
		userId = claims.sub;
	if (!tenantId) throw forbidden();
	return inScope(services.db, { tenantId, userId }, async (tx) => {
		await member(tx, tenantId, userId);
		if (input && 'body' in input) {
			if (input.recipientId) await member(tx, tenantId, input.recipientId);
			if (input.appointmentId) {
				const visit = await tx
					.selectFrom('appointments')
					.select('id')
					.where('tenantId', '=', tenantId)
					.where('id', '=', input.appointmentId)
					.where('kind', '=', 'spitex')
					.executeTakeFirst();
				if (!visit) throw forbidden();
			}
			const previous = await tx.selectFrom('teamMessages').selectAll().where('id', '=', input.id).executeTakeFirst();
			if (previous) {
				if (
					previous.authorId !== userId ||
					previous.body !== input.body ||
					previous.recipientId !== input.recipientId ||
					previous.appointmentId !== input.appointmentId
				)
					throw new ApiError(409, 'error.conflict');
			} else {
				try {
					await tx
						.insertInto('teamMessages')
						.values({ ...input, tenantId, authorId: userId, seen: [userId] })
						.execute();
				} catch (error) {
					if ((error as { code?: string }).code === '42501') throw forbidden();
					if ((error as { code?: string }).code === '23505') throw new ApiError(409, 'error.conflict');
					throw error;
				}
				await audit(
					tx,
					{
						tenantId,
						actorId: userId,
						action: input.appointmentId ? 'handover.created' : 'message.created',
						target: input.id,
					},
					caller,
				);
			}
		} else if (input) {
			await tx
				.updateTable('teamMessages')
				.set({
					seen: sql<string[]>`array_append(seen,${userId}::uuid)`,
					revision: sql<number>`revision+1`,
					updatedAt: services.now(),
				})
				.where('id', '=', input.readId)
				.where(sql<boolean>`not (${userId}::uuid = any(seen))`)
				.execute();
		}
		const affected = input && ('readId' in input ? input.readId : input.id);
		return history(tx, tenantId, userId, filter, affected);
	});
}

async function history(tx: Tx, tenantId: string, userId: string, filter: MessageHistory, affected?: string) {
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
