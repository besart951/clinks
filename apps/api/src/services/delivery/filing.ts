import { inScope } from '@clinks/db/scope';
import { uuid } from '../../crypto.ts';
import type { Services } from '../context.ts';
import type { InboundLetter } from '../ports/inbound.ts';
import type { MemberScope } from '../permissions.ts';
import { fileAttachments } from './filing-attachments.ts';
import { filingContact } from './filing-contact.ts';

/** A BCC from the team goes to Sent. Other letters go to the sender's contact in the inbox. */
export async function fileLetter(
	services: Pick<Services, 'db' | 'now' | 'stores'>,
	scope: MemberScope,
	letter: InboundLetter,
) {
	const { tenantId } = scope;
	const { messageId, sender, recipients } = letter;
	await inScope(services.db, scope, async (tx) => {
		const { outgoing, partyId } = await filingContact(tx, tenantId, sender, recipients);
		const now = services.now();
		// Different workers can observe the same letter before either removes it from the catch-all mailbox.
		const saved = await tx
			.insertInto('mails')
			.values({
				id: uuid(),
				tenantId,
				folder: outgoing ? 'sent' : 'inbox',
				sender,
				fromName: letter.fromName,
				recipients: JSON.stringify(recipients),
				subject: letter.subject.slice(0, 500),
				body: letter.text.slice(0, 100_000),
				sentAt: letter.sentAt ?? now,
				isRead: outgoing,
				starred: false,
				partyId,
				messageId,
				delivery: null,
				createdAt: now,
				updatedAt: now,
			})
			.onConflict((conflict) =>
				conflict.columns(['tenantId', 'messageId']).where('messageId', 'is not', null).doNothing(),
			)
			.returning('id')
			.executeTakeFirst();
		if (saved) await fileAttachments(tx, services, scope, partyId, letter.attachments);
	});
}
