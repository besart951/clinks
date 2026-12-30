import { createHash } from 'node:crypto';
import { simpleParser, type AddressObject, type ParsedMail } from 'mailparser';
import type { InboundLetter } from '../../services/ports/inbound.ts';

function addressesOf(field: AddressObject | AddressObject[] | undefined): string[] {
	const objects = Array.isArray(field) ? field : field ? [field] : [];
	return objects.flatMap((object) => object.value.map((entry) => entry.address ?? '').filter(Boolean));
}

function envelope(parsed: ParsedMail) {
	const header = (name: string) => {
		const value = parsed.headers.get(name);
		if (typeof value === 'string') return [value];
		return value && typeof value === 'object' && 'value' in value ? addressesOf(value as AddressObject) : [];
	};
	return [...header('delivered-to'), ...header('x-original-to')];
}

/** A failed mailbox acknowledgement retries the same delivery. A reused UID or a new copy must remain distinct. */
function fallbackId(id: string, raw: Buffer, domain: string) {
	const digest = createHash('sha256').update(id).update('\0').update(raw).digest('base64url');
	return `<inbound-${digest}@${domain}>`;
}
export async function decodeMail(id: string, raw: Buffer, domain: string): Promise<InboundLetter> {
	const parsed = await simpleParser(raw);
	const sender = addressesOf(parsed.from)[0]?.toLowerCase() ?? '';
	return {
		messageId: parsed.messageId || fallbackId(id, raw, domain),
		envelope: envelope(parsed),
		recipients: [...addressesOf(parsed.to), ...addressesOf(parsed.cc)].map((a) => a.toLowerCase()),
		sender,
		fromName: parsed.from?.value[0]?.name || sender,
		subject: parsed.subject ?? '',
		// mailparser has already decoded the delivery status into the body. Quoted files are not status reports.
		text: parsed.text ?? '',
		sentAt: parsed.date,
		attachments: parsed.attachments
			.filter((file) => file.contentDisposition === 'attachment')
			.map((file) => ({ type: file.contentType, name: file.filename, bytes: file.content })),
	};
}
