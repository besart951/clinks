import type { OutboxAttachment } from '@clinks/db/schema';
import { createHash } from 'node:crypto';
import { type MailAttachment } from '../ports/mail.ts';

export async function readAttachment(
	attachment: OutboxAttachment,
	source: { read: () => Promise<Uint8Array> } | null,
): Promise<MailAttachment> {
	if ('inlineBase64' in attachment)
		return {
			filename: attachment.filename,
			content: Buffer.from(attachment.inlineBase64, 'base64'),
			contentType: attachment.contentType,
		};
	if (!source) throw new ArchiveMismatch();
	const content = await source.read();
	if (attachment.sha256 && createHash('sha256').update(content).digest('hex') !== attachment.sha256)
		throw new ArchiveMismatch();
	return { filename: attachment.filename, content, contentType: attachment.contentType };
}
/** The archived file no longer matches the checksum recorded when it was archived: never send it. */
export class ArchiveMismatch extends Error {
	constructor() {
		super('archived file does not match its checksum');
		this.name = 'ArchiveMismatch';
	}
}
