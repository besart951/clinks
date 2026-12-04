import type { MailSendCancelInput, MailSendInput, MailSendResult, OwnSenderView } from '@clinks/contracts/mail';
import type { Tx } from '@clinks/db/scope';
import { roleGrants } from '@clinks/domain/permissions';
import { fillPlaceholders, placeholderRecipient, type PlaceholderRecipient } from '@clinks/domain/placeholders';
import { blocksFromText } from '@clinks/mail-layout/layout';
import { sql } from 'kysely';
import { ApiError } from '../errors.ts';
import type { AccessClaims } from '../tokens.ts';
import { audit } from './audit.ts';
import type { Caller, Services } from './context.ts';
import type { Sender } from './mail-senders.ts';
import { enqueueMail, outboxMessageId } from './outbox.ts';
import { loadPartyAggregates } from './party-loader.ts';
import { activeRole, requirePermission, withPermission, type MemberScope } from './permissions.ts';

/**
 * The mail module's «Senden»: each recipient gets a mail of their own, with the placeholders filled for them, from
 * the caller's personal sender or a business sender their role may use. Filed under Mail › Gesendet with its delivery.
 */
export class MailComposeService {
	readonly #services: Services;
	constructor(services: Services) {
		this.#services = services;
	}

	/** The senders the caller may pick: their own, and the business senders when their role allows. */
	senders(claims: AccessClaims): Promise<OwnSenderView[]> {
		return withPermission(this.#services.db, claims, 'mail.write', async (tx, scope) => {
			const business = await this.#mayUseBusiness(tx, scope);
			const rows = await tx
				.selectFrom('mailSenders')
				.innerJoin('mailDomains', 'mailDomains.id', 'mailSenders.domainId')
				.select([
					'mailSenders.id',
					'mailSenders.kind',
					'mailSenders.address',
					'mailSenders.displayName',
					'mailDomains.status',
				])
				.where((eb) =>
					eb.or([
						eb('mailSenders.userId', '=', scope.userId),
						...(business ? [eb('mailSenders.kind', '=', 'business')] : []),
					]),
				)
				.orderBy('mailSenders.kind', 'desc')
				.execute();
			return rows.map((row) => ({
				id: row.id,
				kind: row.kind as OwnSenderView['kind'],
				address: row.address,
				displayName: row.displayName,
				active: !!this.#services.relay && row.status === 'verified',
			}));
		});
	}

	send(claims: AccessClaims, input: MailSendInput, caller: Caller): Promise<MailSendResult> {
		return withPermission(this.#services.db, claims, 'mail.write', async (tx, scope) => {
			await this.#withinLimit(tx, scope.tenantId, input.to.length);
			const sender = await this.#sender(tx, scope, input.senderId);
			const attachments = await this.#attachments(tx, scope, input.attachmentIds);
			const headers = await this.#threading(tx, input.replyToId);
			const tenant = await tx
				.selectFrom('tenants')
				.select('name')
				.where('id', '=', scope.tenantId)
				.executeTakeFirstOrThrow();
			const suppressed: string[] = [];
			const outboxIds: string[] = [];
			const delay = this.#services.config.MAIL_UNDO_SECONDS ?? 0;
			const dueAt = delay > 0 ? new Date(this.#services.now().getTime() + delay * 1000) : undefined;
			const parties = await partiesByAddress(tx, input.to);
			for (const to of input.to) {
				const recipient = parties.get(to.toLowerCase()) ?? null;
				const queued = await enqueueMail(tx, scope.tenantId, {
					kind: 'personal',
					createdAt: this.#services.now(),
					to,
					subject: fillPlaceholders(input.subject, recipient, tenant.name),
					content: { blocks: blocksFromText(fillPlaceholders(input.body, recipient, tenant.name)) },
					...sender,
					attachments,
					headers,
					partyId: recipient?.partyId ?? null,
					file: true,
					dueAt,
				});
				if (queued.suppressed) suppressed.push(to);
				else outboxIds.push(queued.id);
			}
			if (input.draftId)
				await tx.deleteFrom('mails').where('id', '=', input.draftId).where('folder', '=', 'drafts').execute();
			await audit(
				tx,
				{
					action: 'mail.sent',
					actorId: scope.userId,
					tenantId: scope.tenantId,
					meta: { recipients: input.to.length, suppressed: suppressed.length },
				},
				caller,
			);
			return {
				queued: outboxIds.length,
				suppressed,
				outboxIds,
				undoUntil: dueAt && outboxIds.length > 0 ? dueAt.toISOString() : null,
			};
		});
	}

	/**
	 * «Undo send»: takes the mails back while they still wait in the queue, with their copies under Gesendet. All or
	 * nothing: once one of them is due or being sent, it is too late for the whole send.
	 */
	cancel(claims: AccessClaims, input: MailSendCancelInput, caller: Caller): Promise<{ cancelled: number }> {
		return withPermission(this.#services.db, claims, 'mail.write', async (tx, scope) => {
			const now = this.#services.now();
			const waiting = await tx
				.selectFrom('mailOutbox')
				.innerJoin('auth.mailQueue', 'auth.mailQueue.outboxId', 'mailOutbox.id')
				.select('mailOutbox.id')
				.where('mailOutbox.id', 'in', input.outboxIds)
				.where('mailOutbox.kind', '=', 'personal')
				.where('mailOutbox.status', '=', 'queued')
				.where('auth.mailQueue.dueAt', '>', now)
				.where('auth.mailQueue.lockedUntil', 'is', null)
				.forUpdate()
				.execute();
			if (waiting.length !== new Set(input.outboxIds).size) throw new ApiError(409, 'error.ws.mail_already_sent');
			await tx
				.deleteFrom('mails')
				.where('folder', '=', 'sent')
				.where('messageId', 'in', input.outboxIds.map(outboxMessageId))
				.execute();
			// The queue entries go with their outbox rows.
			await tx.deleteFrom('mailOutbox').where('id', 'in', input.outboxIds).execute();
			await audit(
				tx,
				{
					action: 'mail.cancelled',
					actorId: scope.userId,
					tenantId: scope.tenantId,
					meta: { recipients: input.outboxIds.length },
				},
				caller,
			);
			return { cancelled: input.outboxIds.length };
		});
	}

	/**
	 * Mails from the mail module in the last day, across the workspace, against `MAIL_DAILY_LIMIT`. The lock makes
	 * parallel sends of one workspace count one after another instead of all passing on the same count.
	 */
	async #withinLimit(tx: Tx, tenantId: string, adding: number) {
		await sql`select pg_advisory_xact_lock(hashtext(${`mail-limit:${tenantId}`}))`.execute(tx);
		const limit = this.#services.config.MAIL_DAILY_LIMIT ?? 500;
		const { count } = await tx
			.selectFrom('mailOutbox')
			.select((eb) => eb.fn.countAll<string>().as('count'))
			.where('kind', '=', 'personal')
			.where('createdAt', '>=', new Date(this.#services.now().getTime() - 86_400_000))
			.executeTakeFirstOrThrow();
		if (Number(count) + adding > limit) throw new ApiError(429, 'error.ws.mail_limit');
	}

	/**
	 * The sender: a chosen one the caller may use, else their personal sender, else the platform address with their
	 * name and their address for replies. The personal signature comes from the profile.
	 */
	async #sender(tx: Tx, scope: MemberScope, senderId: string | null) {
		const me = await tx
			.selectFrom('users')
			.select(['email', 'firstName', 'lastName', 'mailSignature'])
			.where('id', '=', scope.userId)
			.executeTakeFirstOrThrow();
		const query = tx
			.selectFrom('mailSenders')
			.select(['id', 'kind', 'userId', 'displayName', 'address', 'replyTo', 'signature']);
		const chosen = senderId
			? await query.where('id', '=', senderId).executeTakeFirst()
			: await query.where('userId', '=', scope.userId).executeTakeFirst();
		if (senderId && !chosen) throw new ApiError(404, 'error.ws.not_found');
		if (chosen?.kind === 'newsletter') throw new ApiError(403, 'error.ws.mail_sender_forbidden');
		if (chosen?.kind === 'personal' && chosen.userId !== scope.userId)
			throw new ApiError(403, 'error.ws.mail_sender_forbidden');
		if (chosen?.kind === 'business' && !(await this.#mayUseBusiness(tx, scope)))
			throw new ApiError(403, 'error.ws.mail_sender_forbidden');
		if (!chosen)
			return { fromName: `${me.firstName} ${me.lastName}`.trim() || me.email, replyTo: me.email, sender: null };
		const sender: Sender = {
			id: chosen.id,
			displayName: chosen.displayName,
			address: chosen.address,
			replyTo: chosen.replyTo,
			signature: chosen.kind === 'personal' ? me.mailSignature : chosen.signature,
		};
		return { sender };
	}

	async #mayUseBusiness(tx: Tx, scope: MemberScope) {
		return roleGrants(await activeRole(tx, scope.tenantId, scope.userId), 'mail.business');
	}

	async #attachments(tx: Tx, scope: MemberScope, ids: string[]) {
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
	async #threading(tx: Tx, replyToId: string | null): Promise<Record<string, string>> {
		if (!replyToId) return {};
		const original = await tx.selectFrom('mails').select('messageId').where('id', '=', replyToId).executeTakeFirst();
		const messageId = original?.messageId ? String(original.messageId) : null;
		return messageId ? { 'In-Reply-To': messageId, References: messageId } : {};
	}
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
	const partyByEmail = new Map<string, string>();
	for (const row of matches) {
		const email = row.value.trim().toLowerCase();
		if (!partyByEmail.has(email)) partyByEmail.set(email, row.partyId);
	}
	const aggregates = await loadPartyAggregates(tx, [...partyByEmail.values()]);
	const result = new Map<string, PlaceholderRecipient & { partyId: string }>();
	for (const [email, partyId] of partyByEmail) {
		const agg = aggregates.get(partyId as never);
		if (agg) result.set(email, { partyId, ...placeholderRecipient(agg.identity) });
	}
	return result;
}
