import type { Tx } from '@clinks/db/scope';
import type { WithSecrets } from '../context.ts';
import { openOutbox } from './outbox.ts';
import { renderQueuedMail, type QueuedMail } from './message.ts';

type InlineAttachment = { filename: string; contentType: string; base64: string };
export type EncryptedMessage = { text: string; html: string; subject: string; inlineAttachments?: InlineAttachment[] };
export async function enqueuePrivateMail(
	tx: Tx,
	services: WithSecrets<'seal'>,
	tenantId: string,
	mail: QueuedMail & { kind: 'system' },
	options: { attachmentContractId?: string; inlineAttachments?: InlineAttachment[]; displaySubject?: string } = {},
) {
	const displaySubject = options.displaySubject ?? mail.subject;
	const { tenant, enqueue } = await openOutbox(tx, tenantId);
	const rendered = renderQueuedMail(mail, tenant);
	const queued = await enqueue({
		kind: mail.kind,
		mediaScope: mail.mediaScope,
		sender: mail.sender,
		replyTo: mail.replyTo,
		fromName: mail.fromName,
		to: mail.to,
		subject: displaySubject,
		content: { blocks: [{ kind: 'text', text: displaySubject }] },
		file: false,
		dueAt: mail.dueAt,
	});
	if (!queued.suppressed)
		await tx
			.insertInto('auth.contractMail')
			.values({
				outboxId: queued.id,
				tenantId,
				encryptedContent: await services.secrets.seal(
					JSON.stringify({ ...rendered, subject: mail.subject, inlineAttachments: options.inlineAttachments }),
					'private-mail:' + queued.id,
				),
				attachmentContractId: options.attachmentContractId ?? null,
			})
			.execute();
	return queued;
}
