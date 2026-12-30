import { type MailBlock } from '@clinks/mail-layout/layout';
import type { Tx } from '@clinks/db/scope';
import { enqueuePrivateMail } from '../mail/private.ts';
import { defaultSender } from '../mail/senders.ts';
import { translate } from '../../i18n.ts';
import { uuid } from '../../crypto.ts';
import type { WithConfig, WithSecrets } from '../context.ts';
import { handoffUrl, type ContractRow, type SignerRow } from './common.ts';

export type ContractMailServices = WithConfig<'WEB_ORIGIN'> & WithSecrets<'deriveToken' | 'seal'>;

type Message = 'invite' | 'remind' | 'otp' | 'sealed' | 'declined';
export async function contractMail(
	tx: Tx,
	services: ContractMailServices,
	row: ContractRow,
	to: string,
	message: Message,
	extra: { signerId?: string; code?: string } = {},
) {
	const subject = translate(row.locale, 'mail.contract.notice');
	const blocks: MailBlock[] = [
		{
			kind: 'text',
			text: translate(row.locale, ('mail.contract.' + message) as `mail.contract.${Message}`, {
				code: extra.code ?? '',
			}),
		},
	];
	if (extra.signerId)
		blocks.push({
			kind: 'button',
			label: translate(row.locale, 'mail.contract.open'),
			href: handoffUrl(services, row.id, extra.signerId),
		});
	const queued = await enqueuePrivateMail(
		tx,
		services,
		row.tenantId,
		{ kind: 'system', sender: await defaultSender(tx, 'business'), to, subject, content: { blocks } },
		{ attachmentContractId: message === 'sealed' ? row.id : undefined },
	);
	return !queued.suppressed;
}
export async function notifyPractice(
	tx: Tx,
	services: ContractMailServices,
	row: ContractRow,
	kind: 'sealed' | 'declined',
) {
	if (!row.createdBy) return;
	const user = await tx.selectFrom('users').select('email').where('id', '=', row.createdBy).executeTakeFirst();
	const membership = await tx
		.selectFrom('memberships')
		.select('id')
		.where('tenantId', '=', row.tenantId)
		.where('userId', '=', row.createdBy)
		.where('status', '=', 'active')
		.executeTakeFirst();
	if (!membership) return;
	await tx
		.insertInto('notifications')
		.values({
			id: uuid(),
			tenantId: row.tenantId,
			userId: row.createdBy,
			kind: 'system',
			message: { key: kind === 'sealed' ? 'ui.ws.contract_completed_notice' : 'mail.contract.declined', params: {} },
			href: '#/contracts',
			isRead: false,
		})
		.execute();
	if (kind === 'declined' && user) await contractMail(tx, services, row, user.email, kind);
}
export const externalDelivery = (signer: SignerRow) =>
	signer.kind === 'external' && signer.delivery === 'email' && !!signer.signerEmail;
