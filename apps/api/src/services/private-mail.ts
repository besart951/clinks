import type { Tx } from '@clinks/db/scope';
import type { Services } from './context.ts';
import { enqueueMail, renderQueuedMail, type QueuedMail } from './outbox.ts';
import { sealedPdf } from './contracts/storage.ts';
import { readContract } from './contracts/common.ts';

type InlineAttachment = { filename: string; contentType: string; base64: string };
type EncryptedMessage = { text: string; html: string; subject: string; inlineAttachments?: InlineAttachment[] };
export async function enqueuePrivateMail(
	tx: Tx,
	services: Services,
	tenantId: string,
	mail: QueuedMail & { kind: 'system' },
	options: { attachmentContractId?: string; inlineAttachments?: InlineAttachment[]; displaySubject?: string } = {},
) {
	const displaySubject = options.displaySubject ?? mail.subject;
	const tenant = await tx
		.selectFrom('tenants')
		.select(['name', 'brandColor', 'locale', 'address'])
		.where('id', '=', tenantId)
		.executeTakeFirstOrThrow();
	const rendered = renderQueuedMail(mail, tenant);
	const queued = await enqueueMail(tx, tenantId, {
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
export async function privateMailContent(tx: Tx, services: Services, outboxId: string) {
	const payload = await tx
		.selectFrom('auth.contractMail')
		.selectAll()
		.where('outboxId', '=', outboxId)
		.executeTakeFirst();
	if (!payload) return null;
	const body: EncryptedMessage = JSON.parse(
		await services.secrets.open(payload.encryptedContent, 'private-mail:' + outboxId),
	);
	const attachments = (body.inlineAttachments ?? []).map((a) => ({
		filename: a.filename,
		contentType: a.contentType,
		content: Buffer.from(a.base64, 'base64'),
	}));
	if (payload.attachmentContractId)
		attachments.push({
			filename: 'contract-' + payload.attachmentContractId + '.pdf',
			content: await sealedPdf(tx, services, await readContract(tx, payload.attachmentContractId)),
			contentType: 'application/pdf',
		});
	return { ...body, attachments };
}
