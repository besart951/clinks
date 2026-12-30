import { mailSenderView, type MailSenderInput } from '@clinks/contracts/mail';
import type { Tx } from '@clinks/db/scope';
import { senderFits, validSenderOwner } from '@clinks/domain/mail-domains';
import { uuid } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import type { Caller } from '../context.ts';
import { recordChange, type ManageSettings } from './settings-access.ts';

/** The domain an address belongs to: one of the workspace's, of the purpose the sender kind needs. */
async function domainFor(tx: Tx, tenantId: string, input: MailSenderInput) {
	if (!validSenderOwner(input.kind, input.userId))
		throw new ApiError(400, 'error.validation', { userId: 'error.ws.mail_sender_owner' });
	const domain = input.address.split('@')[1].toLowerCase();
	const row = await tx
		.selectFrom('mailDomains')
		.select(['id', 'purpose', 'status'])
		.where('domain', '=', domain)
		.executeTakeFirst();
	if (!row || !senderFits(input.kind, row.purpose))
		throw new ApiError(400, 'error.validation', { address: 'error.ws.mail_sender_domain' });
	if (input.userId) {
		const member = await tx
			.selectFrom('memberships')
			.select('id')
			.where('tenantId', '=', tenantId)
			.where('userId', '=', input.userId)
			.where('status', '=', 'active')
			.executeTakeFirst();
		if (!member) throw new ApiError(400, 'error.validation', { userId: 'error.ws.not_found' });
	}
	return row;
}

function senderConflict(error: unknown): never {
	if ((error as { code?: string })?.code === '23505') throw new ApiError(409, 'error.ws.mail_sender_taken');
	throw error;
}
export function senderSettings(change: ManageSettings, relay: boolean) {
	return {
		saveSender(claims: AccessClaims, id: string | null, input: MailSenderInput, caller: Caller) {
			return change(claims, async (tx, scope) => {
				const domain = await domainFor(tx, scope.tenantId, input);
				const values = { ...input, address: input.address.toLowerCase(), domainId: domain.id };
				if (input.isDefault && input.kind !== 'personal')
					await tx.updateTable('mailSenders').set({ isDefault: false }).where('kind', '=', input.kind).execute();
				const row = await (
					id
						? tx.updateTable('mailSenders').set(values).where('id', '=', id).returningAll().executeTakeFirst()
						: tx
								.insertInto('mailSenders')
								.values({ ...values, id: uuid(), tenantId: scope.tenantId })
								.returningAll()
								.executeTakeFirst()
				).catch(senderConflict);
				if (!row) throw new ApiError(404, 'error.ws.not_found');
				await recordChange(tx, scope, caller, 'mail_sender.saved', row.id, { address: row.address });
				return mailSenderView(row, relay && domain.status === 'verified');
			});
		},
		removeSender(claims: AccessClaims, id: string, caller: Caller) {
			return change(claims, async (tx, scope) => {
				const removed = await tx.deleteFrom('mailSenders').where('id', '=', id).executeTakeFirst();
				if (removed.numDeletedRows === 0n) throw new ApiError(404, 'error.ws.not_found');
				await recordChange(tx, scope, caller, 'mail_sender.deleted', id);
			});
		},
	};
}
