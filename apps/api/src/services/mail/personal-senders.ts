import type { OwnSenderView } from '@clinks/contracts/mail';
import type { Tx } from '@clinks/db/scope';
import { roleGrants } from '@clinks/domain/permissions';
import { ApiError } from '../../errors.ts';
import type { Sender } from './senders.ts';
import { activeRole, type MemberScope } from '../permissions.ts';

export async function availableSenders(tx: Tx, scope: MemberScope, deliveryEnabled: boolean): Promise<OwnSenderView[]> {
	const business = await mayUseBusiness(tx, scope);
	const rows = await tx
		.selectFrom('mailSenders')
		.innerJoin('mailDomains', 'mailDomains.id', 'mailSenders.domainId')
		.select([
			'mailSenders.id',
			'mailSenders.kind',
			'mailSenders.address',
			'mailSenders.displayName',
			'mailDomains.status',
		])
		.where((eb) =>
			eb.or([
				eb('mailSenders.userId', '=', scope.userId),
				...(business ? [eb('mailSenders.kind', '=', 'business')] : []),
			]),
		)
		.orderBy('mailSenders.kind', 'desc')
		.execute();
	return rows.map((row) => ({
		id: row.id,
		kind: row.kind as OwnSenderView['kind'],
		address: row.address,
		displayName: row.displayName,
		active: deliveryEnabled && row.status === 'verified',
	}));
}

/**
 * The sender: a chosen one the caller may use, else their personal sender, else the platform address with their
 * name and their address for replies. The personal signature comes from the profile.
 */
export async function personalSender(tx: Tx, scope: MemberScope, senderId: string | null) {
	const me = await tx
		.selectFrom('users')
		.select(['email', 'firstName', 'lastName', 'mailSignature'])
		.where('id', '=', scope.userId)
		.executeTakeFirstOrThrow();
	const query = tx
		.selectFrom('mailSenders')
		.select(['id', 'kind', 'userId', 'displayName', 'address', 'replyTo', 'signature']);
	const chosen = senderId
		? await query.where('id', '=', senderId).executeTakeFirst()
		: await query.where('userId', '=', scope.userId).executeTakeFirst();
	if (senderId && !chosen) throw new ApiError(404, 'error.ws.not_found');
	if (chosen?.kind === 'newsletter') throw new ApiError(403, 'error.ws.mail_sender_forbidden');
	if (chosen?.kind === 'personal' && chosen.userId !== scope.userId)
		throw new ApiError(403, 'error.ws.mail_sender_forbidden');
	if (chosen?.kind === 'business' && !(await mayUseBusiness(tx, scope)))
		throw new ApiError(403, 'error.ws.mail_sender_forbidden');
	if (!chosen)
		return { fromName: `${me.firstName} ${me.lastName}`.trim() || me.email, replyTo: me.email, sender: null };
	const sender: Sender = {
		id: chosen.id,
		displayName: chosen.displayName,
		address: chosen.address,
		replyTo: chosen.replyTo,
		signature: chosen.kind === 'personal' ? me.mailSignature : chosen.signature,
	};
	return { sender };
}

async function mayUseBusiness(tx: Tx, scope: MemberScope) {
	return roleGrants(await activeRole(tx, scope.tenantId, scope.userId), 'mail.business');
}
