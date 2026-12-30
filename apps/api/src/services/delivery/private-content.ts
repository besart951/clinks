import type { Tx } from '@clinks/db/scope';
import type { Services, WithSecrets } from '../context.ts';
import { readContract } from '../contracts/common.ts';
import { sealedPdf } from '../contracts/storage.ts';

type Dependencies = Pick<Services, 'stores'> & WithSecrets<'open'>;

import type { EncryptedMessage } from '../mail/private.ts';
export async function privateMailContent(tx: Tx, services: Dependencies, outboxId: string) {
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
