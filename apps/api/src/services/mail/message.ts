import type { MediaScope } from '@clinks/domain/media';
import type { MailKind } from '@clinks/domain/mail';
import type { OutboxAttachment } from '@clinks/db/schema';
import { renderMail, type MailContent, type MailExtras } from '@clinks/mail-layout/layout';
import type { Sender } from './senders.ts';

/** One mail a workspace sends; the outbox renders it in the workspace's layout and the worker sends it. */
export interface QueuedMail {
	mediaScope?: MediaScope;
	kind: MailKind;
	to: string;
	subject: string;
	content: MailContent;
	/** The workspace address it goes out from; without one the platform address with the workspace's name. */
	sender?: Sender | null;
	/** Display name; the sender's, else the workspace's name. */
	fromName?: string;
	/** Where replies go; the sender's reply-to or address when not given. */
	replyTo?: string;
	attachments?: OutboxAttachment[];
	headers?: Record<string, string>;
	partyId?: string | null;
	/** The campaign this newsletter mail belongs to; its numbers follow the delivery. */
	campaignId?: string;
	/** Keep a copy under Mail › Gesendet: by default for mail to a contact, never for newsletters. */
	file?: boolean;
	/** Not before then, e.g. while «undo send» can still take it back; omitted: right away. */
	dueAt?: Date;
	createdAt?: Date;
	extras?: MailExtras;
}

export type MailBrand = {
	name: string;
	brandColor: string;
	locale: string;
	address: { street: string; houseNumber: string; zip: string; city: string };
};
export function renderQueuedMail(mail: QueuedMail, tenant: MailBrand) {
	const sender = mail.sender;
	return renderMail(
		{ ...mail.content, signature: mail.content.signature ?? (sender?.signature || undefined) },
		{ name: tenant.name, color: tenant.brandColor, footer: addressLines(tenant.address) },
		{ locale: tenant.locale, ...mail.extras },
	);
}

function addressLines(address: { street: string; houseNumber: string; zip: string; city: string }) {
	return [`${address.street} ${address.houseNumber}`.trim(), `${address.zip} ${address.city}`.trim()].filter(Boolean);
}

/** Address, signature and rendered body shared by the outbox and its sent copy. */
export function prepareMessage(mail: QueuedMail, tenant: MailBrand) {
	const sender = mail.sender ?? null;
	const rendered = renderQueuedMail(mail, tenant);
	const fromName = mail.fromName ?? sender?.displayName ?? tenant.name;
	const replyTo = mail.replyTo ?? sender?.replyTo ?? sender?.address ?? null;

	return {
		kind: mail.kind,
		mediaScope: mail.mediaScope ?? null,
		createdAt: mail.createdAt,
		senderId: sender?.id ?? null,
		fromName,
		replyTo,
		recipient: mail.to,
		subject: mail.subject,
		textBody: rendered.text,
		htmlBody: rendered.html,
		attachments: JSON.stringify(mail.attachments ?? []),
		headers: JSON.stringify(mail.headers ?? {}),
		partyId: mail.partyId ?? null,
		campaignId: mail.campaignId ?? null,
	};
}
