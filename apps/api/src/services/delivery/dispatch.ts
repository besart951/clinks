import { inScope } from '@clinks/db/scope';
import type { Services, WithConfig, WithSecrets } from '../context.ts';
import { documentByteSource } from '../documents/read.ts';
import { bounceAddress, outboxMessageId } from '../mail/addresses.ts';
import { ownIdentity } from '../mail/senders.ts';
import { privateMailContent } from './private-content.ts';
import { dequeue, settle } from './settlement.ts';
import { mayDeliverCampaign } from '../newsletter/consent-check.ts';
import { readAttachment } from './attachments.ts';
import { recordDelivery, recordFailure } from './attempts.ts';
import type { DeliveryJob } from './worker.ts';

export type DeliveryServices = Pick<Services, 'db' | 'now' | 'stores' | 'mailer' | 'relay' | 'resolveTxt'> &
	WithConfig<'INBOUND_DOMAIN' | 'MAIL_SPF_INCLUDE'> &
	WithSecrets<'open'>;

async function prepare(services: Pick<Services, 'db' | 'stores' | 'now'>, { outboxId, tenantId }: DeliveryJob) {
	return inScope(services.db, { tenantId, userId: null }, async (tx) => {
		const mail = await tx.selectFrom('mailOutbox').selectAll().where('id', '=', outboxId).executeTakeFirst();
		if (!mail || mail.status !== 'queued') {
			await dequeue(tx, outboxId);
			return null;
		}
		// A test copy has no campaign or party and is sent to the authenticated writer.
		if (
			mail.kind === 'campaign' &&
			!mail.headers['List-Unsubscribe']?.endsWith('/test>') &&
			(!mail.partyId || !(await mayDeliverCampaign(tx, mail.partyId, mail.recipient.toLowerCase())))
		) {
			await settle(tx, outboxId, 'suppressed', services.now());
			return null;
		}
		const sources = await Promise.all(
			mail.attachments.map(async (attachment) => ({
				attachment,
				source: 'documentId' in attachment ? await documentByteSource(tx, services, attachment.documentId) : null,
			})),
		);
		return { mail, sources };
	});
}

async function send(
	services: DeliveryServices,
	tenantId: string,
	{ mail, sources }: NonNullable<Awaited<ReturnType<typeof prepare>>>,
) {
	const own = mail.senderId ? await ownIdentity(services, tenantId, mail.senderId) : null;
	const messageId = mail.messageId ?? outboxMessageId(mail.id);
	const transport = own && services.relay ? services.relay : services.mailer;
	const attachments = await Promise.all(sources.map((entry) => readAttachment(entry.attachment, entry.source)));
	const privateContent =
		mail.kind === 'system'
			? await inScope(services.db, { tenantId, userId: null }, (tx) => privateMailContent(tx, services, mail.id))
			: null;
	if (privateContent) attachments.push(...privateContent.attachments);
	await transport.send({
		from: own?.from,
		dkim: own?.dkim,
		to: mail.recipient,
		subject: privateContent?.subject ?? mail.subject,
		text: privateContent?.text ?? mail.textBody,
		html: privateContent?.html ?? mail.htmlBody,
		fromName: mail.fromName,
		replyTo: mail.replyTo ?? undefined,
		headers: mail.headers,
		messageId,
		returnPath: services.config.INBOUND_DOMAIN
			? bounceAddress(mail.id, tenantId, services.config.INBOUND_DOMAIN)
			: undefined,
		attachments,
	});
}

export async function dispatchMail(services: DeliveryServices, job: DeliveryJob) {
	const prepared = await prepare(services, job);
	if (!prepared) return;
	const { outboxId, tenantId } = job;
	const scope = { tenantId, userId: null };
	const attempts = prepared.mail.attempts + 1;
	try {
		await send(services, tenantId, prepared);
	} catch (error) {
		return inScope(services.db, scope, (tx) => recordFailure(tx, outboxId, attempts, error, services.now()));
	}
	await inScope(services.db, scope, (tx) => recordDelivery(tx, outboxId, attempts, services.now()));
}
