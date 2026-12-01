import { privateMailContent } from './private-mail.ts';
import { newsletterAddress } from '@clinks/domain/party-contactable';
import { loadPartyAggregate } from './party-loader.ts';
import { inScope, type Tx } from '@clinks/db/scope';
import type { OutboxAttachment } from '@clinks/db/schema';
import { createHash } from 'node:crypto';
import { sql } from 'kysely';
import { isPermanentFailure, type MailAttachment } from '../mailer.ts';
import type { Services } from './context.ts';
import { documentByteSource } from './files.ts';
import { ownIdentity } from './mail-senders.ts';
import { bounceAddress, dequeue, isSuppressed, outboxMessageId, settle } from './outbox.ts';

/** Minutes to wait before the 2nd, 3rd … attempt; after the last one the mail is marked failed. */
const backoffMinutes = [1, 5, 30, 120, 360];

/** A queued or retried newsletter can outlive a change of consent or removal of the contact point. */
async function mayDeliverCampaign(tx: Tx, partyId: string, email: string) {
	const current = await tx
		.selectFrom('parties')
		.innerJoin('party_contact_points', 'party_contact_points.partyId', 'parties.id')
		.select('parties.newsletterEmail')
		.where('parties.id', '=', partyId)
		.where('newsletter', '=', 'subscribed')
		.where('archived', '=', false)
		.where('channel', '=', 'email')
		.where(sql<string>`lower(trim(value))`, '=', email)
		.executeTakeFirst();
	if (!current || (await isSuppressed(tx, email, 'campaign'))) return false;
	if (current.newsletterEmail) return current.newsletterEmail === email;
	const aggregate = await loadPartyAggregate(tx, partyId);
	return aggregate && newsletterAddress(aggregate) === email;
}

export interface MailWorkerOptions {
	/** Mails claimed per round. */
	batch?: number;
	/** At most this many mails a second, across workspaces (`MAIL_RATE_PER_SECOND`). */
	ratePerSecond?: number;
}

/**
 * Sends what the outbox holds. Claims due rows of `auth.mail_queue` (skipping rows another worker holds), then sends
 * each mail in its workspace's scope. Temporary failures are retried with backoff; a permanent refusal (5xx) or a
 * mismatching archived file ends the mail as failed.
 */
export class MailWorker {
	readonly #services: Services;
	readonly #batch: number;
	readonly #gap: number;
	#timer: ReturnType<typeof setInterval> | null = null;
	#running: Promise<number> | null = null;

	constructor(services: Services, options: MailWorkerOptions = {}) {
		this.#services = services;
		this.#batch = options.batch ?? 20;
		this.#gap = 1000 / (options.ratePerSecond ?? 5);
	}

	start(intervalMs = 2000) {
		this.#timer ??= setInterval(() => void this.runOnce().catch(logFailure), intervalMs);
		this.#timer.unref();
	}

	stop() {
		if (this.#timer) clearInterval(this.#timer);
		this.#timer = null;
	}

	/** Sends one round of due mails; returns how many were handled. One round at a time per worker. */
	runOnce(): Promise<number> {
		this.#running ??= this.#round().finally(() => (this.#running = null));
		return this.#running;
	}

	/** Until nothing is due any more: for tests and for a graceful shutdown. */
	async drain() {
		while ((await this.runOnce()) > 0);
	}

	async #round() {
		const claimed = await this.#claim();
		for (const [index, row] of claimed.entries()) {
			if (index > 0 && this.#gap > 0) await new Promise((resolve) => setTimeout(resolve, this.#gap));
			await this.#send(row.outboxId, row.tenantId).catch(logFailure);
		}
		return claimed.length;
	}

	async #claim() {
		const now = this.#services.now();
		const { rows } = await sql<{ outboxId: string; tenantId: string }>`
			UPDATE auth.mail_queue SET locked_until = ${new Date(now.getTime() + 5 * 60_000)}
			WHERE outbox_id IN (
				SELECT outbox_id FROM auth.mail_queue
				WHERE due_at <= ${now} AND (locked_until IS NULL OR locked_until < ${now})
				ORDER BY due_at LIMIT ${this.#batch}
				FOR UPDATE SKIP LOCKED
			)
			RETURNING outbox_id, tenant_id`.execute(this.#services.db);
		return rows;
	}

	async #send(outboxId: string, tenantId: string) {
		const prepared = await inScope(this.#services.db, { tenantId, userId: null }, async (tx) => {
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
				await settle(tx, outboxId, 'suppressed', this.#services.now());
				return null;
			}
			const sources = await Promise.all(
				mail.attachments.map(async (attachment) => ({
					attachment,
					source:
						'documentId' in attachment ? await documentByteSource(tx, this.#services, attachment.documentId) : null,
				})),
			);
			return { mail, sources };
		});
		if (!prepared) return;
		const { mail, sources } = prepared;
		const own = mail.senderId ? await ownIdentity(this.#services, tenantId, mail.senderId) : null;
		const messageId = mail.messageId ?? outboxMessageId(mail.id);
		let sendError: unknown = null;
		try {
			const transport = own && this.#services.relay ? this.#services.relay : this.#services.mailer;
			const attachments = await Promise.all(sources.map((entry) => this.#attachment(entry.attachment, entry.source)));
			const privateContent =
				mail.kind === 'system'
					? await inScope(this.#services.db, { tenantId, userId: null }, (tx) =>
							privateMailContent(tx, this.#services, mail.id),
						)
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
				returnPath: this.#services.config.INBOUND_DOMAIN
					? bounceAddress(mail.id, tenantId, this.#services.config.INBOUND_DOMAIN)
					: undefined,
				attachments,
			});
		} catch (error) {
			sendError = error;
		}
		await inScope(this.#services.db, { tenantId, userId: null }, async (tx) => {
			if (sendError !== null) return this.#failed(tx, outboxId, mail.attempts + 1, sendError);
			await tx
				.updateTable('mailOutbox')
				.set({ attempts: mail.attempts + 1, sentAt: this.#services.now(), error: null })
				.where('id', '=', outboxId)
				.execute();
			await settle(tx, outboxId, 'sent', this.#services.now());
		});
	}

	/** Records the failure; a temporary one goes back into the queue after its backoff. */
	async #failed(tx: Tx, outboxId: string, attempts: number, error: unknown) {
		const final = isPermanentFailure(error) || error instanceof ArchiveMismatch || attempts > backoffMinutes.length;
		await tx
			.updateTable('mailOutbox')
			.set({ attempts, error: describe(error) })
			.where('id', '=', outboxId)
			.execute();
		if (final) return settle(tx, outboxId, 'failed', this.#services.now());
		const dueAt = new Date(this.#services.now().getTime() + backoffMinutes[attempts - 1] * 60_000);
		await tx.updateTable('auth.mailQueue').set({ dueAt, lockedUntil: null }).where('outboxId', '=', outboxId).execute();
	}

	async #attachment(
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
}

/** The archived file no longer matches the checksum recorded when it was archived: never send it. */
class ArchiveMismatch extends Error {
	constructor() {
		super('archived file does not match its checksum');
		this.name = 'ArchiveMismatch';
	}
}

function describe(error: unknown) {
	const code = (error as { responseCode?: unknown }).responseCode;
	const name = error instanceof Error ? error.name : 'Error';
	return typeof code === 'number' ? `${name} ${code}` : name;
}

function logFailure(error: unknown) {
	console.error(JSON.stringify({ event: 'mail.worker_failed', errorType: (error as Error)?.name ?? 'Error' }));
}
