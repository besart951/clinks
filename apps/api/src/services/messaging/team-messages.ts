import { inScope, type Tx } from '@clinks/db/scope';
import type { MessageInput, MessageHistory } from '@clinks/contracts/messaging/messages';
import type { AccessClaims } from '../../tokens.ts';
import { ApiError, forbidden } from '../../errors.ts';
import type { Caller, Services } from '../context.ts';
import { audit } from '../audit.ts';
import { messageHistory } from './message-history.ts';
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
type Scope = { tenantId: string; userId: string };

export function teamMessages(services: Pick<Services, 'db' | 'now'>) {
	function withMember<T>(claims: AccessClaims, work: (tx: Tx, scope: Scope) => Promise<T>) {
		if (!claims.tenant_id) throw forbidden();
		const scope = { tenantId: claims.tenant_id, userId: claims.sub };
		return inScope(services.db, scope, async (tx) => {
			await member(tx, scope.tenantId, scope.userId);
			return work(tx, scope);
		});
	}
	return {
		history(claims: AccessClaims, filter: MessageHistory) {
			return withMember(claims, (tx, { tenantId, userId }) => messageHistory(tx, tenantId, userId, filter));
		},
		send(claims: AccessClaims, input: MessageInput, caller: Caller) {
			return withMember(claims, async (tx, { tenantId, userId }) => {
				await checkDestination(tx, tenantId, input);
				const created = await insertMessage(tx, { tenantId, userId }, input);
				if (created) {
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
				const result = await messageHistory(tx, tenantId, userId, {}, input.id);
				// A simultaneous retry can have waited for its original to commit.
				// Only acknowledge an identical row visible in this tenant.
				const [saved] = result;
				if (
					!saved ||
					saved.authorId !== userId ||
					saved.body !== input.body ||
					saved.recipientId !== input.recipientId ||
					saved.appointmentId !== input.appointmentId
				)
					throw new ApiError(409, 'error.conflict');
				return result;
			});
		},
		markRead(claims: AccessClaims, readId: string) {
			return withMember(claims, async (tx, { tenantId, userId }) => {
				await tx
					.updateTable('teamMessages')
					.set({
						seen: sql<string[]>`array_append(seen,${userId}::uuid)`,
						revision: sql<number>`revision+1`,
						updatedAt: services.now(),
					})
					.where('id', '=', readId)
					.where(sql<boolean>`not (${userId}::uuid = any(seen))`)
					.execute();
				return messageHistory(tx, tenantId, userId, {}, readId);
			});
		},
	};
}

async function checkDestination(tx: Tx, tenantId: string, input: MessageInput) {
	if (input.recipientId && input.appointmentId) throw new ApiError(400, 'error.validation');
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
}

async function insertMessage(tx: Tx, { tenantId, userId }: Scope, input: MessageInput) {
	try {
		return await tx
			.insertInto('teamMessages')
			.values({ ...input, tenantId, authorId: userId, seen: [userId] })
			.onConflict((conflict) => conflict.column('id').doNothing())
			.returning('id')
			.executeTakeFirst();
	} catch (error) {
		if ((error as { code?: string }).code === '42501') throw forbidden();
		throw error;
	}
}
