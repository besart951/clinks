import type { MailSendInput } from '@clinks/contracts/mail';
import type { Tx } from '@clinks/db/scope';
import type { PartyId } from '@clinks/domain/ids';
import { fillPlaceholders, placeholderRecipient, type PlaceholderRecipient } from '@clinks/domain/placeholders';
import { blocksFromText } from '@clinks/mail-layout/layout';
import { sql } from 'kysely';
import { ApiError } from '../../errors.ts';
import { loadPartyAggregates } from '../parties/aggregate.ts';
import { requirePermission, type MemberScope } from '../permissions.ts';
import type { QueuedMail } from './message.ts';
import { personalSender } from './personal-senders.ts';

/** Resolve shared fields once and keep placeholders and contact links private to the addressed person. */
export async function personalComposer(
	tx: Tx,
	scope: MemberScope,
	input: MailSendInput,
	tenantName: string,
	createdAt: Date,
	dueAt?: Date,
) {
	const sender = await personalSender(tx, scope, input.senderId);
	const attachments = await attachmentsFor(tx, scope, input.attachmentIds);
	const headers = await threading(tx, input.replyToId);
	const parties = await partiesByAddress(tx, input.to);
	return (to: string): QueuedMail => {
		const recipient = parties.get(to.toLowerCase()) ?? null;
		return {
			kind: 'personal',
			createdAt,
			to,
			subject: fillPlaceholders(input.subject, recipient, tenantName),
			content: { blocks: blocksFromText(fillPlaceholders(input.body, recipient, tenantName)) },
			...sender,
			attachments,
			headers,
			partyId: recipient?.partyId ?? null,
			file: true,
			dueAt,
		};
	};
}

async function attachmentsFor(tx: Tx, scope: MemberScope, ids: string[]) {
	if (ids.length === 0) return [];
	await requirePermission(tx, scope.tenantId, scope.userId, 'documents.read');
	const documents = await tx
		.selectFrom('documents')
		.select(['id', 'name', 'mimeType', 'size'])
		.where('id', 'in', ids)
		.execute();
	if (documents.length !== new Set(ids).size) throw new ApiError(400, 'error.ws.mail_attachment_invalid');
	const totalSize = documents.reduce((sum, doc) => sum + Number(doc.size ?? 0), 0);
	if (totalSize > 10 * 1024 * 1024) throw new ApiError(400, 'error.validation');
	return documents.map((doc) => ({
		documentId: String(doc.id),
		filename: String(doc.name),
		contentType: String(doc.mimeType),
	}));
}

/** A reply carries In-Reply-To and References of the mail it answers, so mail apps keep the thread. */
async function threading(tx: Tx, replyToId: string | null): Promise<Record<string, string>> {
	if (!replyToId) return {};
	const original = await tx.selectFrom('mails').select('messageId').where('id', '=', replyToId).executeTakeFirst();
	const messageId = original?.messageId ? String(original.messageId) : null;
	return messageId ? { 'In-Reply-To': messageId, References: messageId } : {};
}

/** The party a recipient address belongs to, for the placeholders and to file the mail at them. */
async function partiesByAddress(tx: Tx, addresses: string[]) {
	const lowered = [...new Set(addresses.map((address) => address.trim().toLowerCase()).filter(Boolean))];
	if (lowered.length === 0) return new Map<string, PlaceholderRecipient & { partyId: string }>();
	const matches = await tx
		.selectFrom('party_contact_points')
		.select(['partyId', 'value'])
		.where('channel', '=', 'email')
		.where(sql<boolean>`lower(trim(value)) = ANY(${lowered})`)
		.orderBy('isPrimary', 'desc')
		.orderBy('createdAt', 'asc')
		.execute();
	const partyByEmail = new Map<string, PartyId>();
	for (const row of matches) {
		const email = row.value.trim().toLowerCase();
		if (!partyByEmail.has(email)) partyByEmail.set(email, row.partyId as PartyId);
	}
	const aggregates = await loadPartyAggregates(tx, [...partyByEmail.values()]);
	const result = new Map<string, PlaceholderRecipient & { partyId: string }>();
	for (const [email, partyId] of partyByEmail) {
		const agg = aggregates.get(partyId);
		if (agg) result.set(email, { partyId, ...placeholderRecipient(agg.identity) });
	}
	return result;
}
