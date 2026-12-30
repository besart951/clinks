import type { MailSendCancelInput, MailSendInput, MailSendResult, OwnSenderView } from '@clinks/contracts/mail';
import type { Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import { ApiError } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services, WithConfig } from '../context.ts';
import { withPermission } from '../permissions.ts';
import { outboxMessageId } from './addresses.ts';
import { openOutbox } from './outbox.ts';
import { personalComposer } from './personal-message.ts';
import { availableSenders } from './personal-senders.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'relay'> & WithConfig<'MAIL_DAILY_LIMIT' | 'MAIL_UNDO_SECONDS'>;

/**
 * The mail module’s «Senden» gives each recipient a mail of their own, with the placeholders filled for them, from
 * the caller's personal sender or a business sender their role may use. Filed under Mail › Gesendet with its delivery.
 */
export class MailComposeService {
	readonly #services: Dependencies;
	constructor(services: Dependencies) {
		this.#services = services;
	}

	/** The senders the caller may pick: their own, and the business senders when their role allows. */
	senders(claims: AccessClaims): Promise<OwnSenderView[]> {
		return withPermission(this.#services.db, claims, 'mail.write', (tx, scope) =>
			availableSenders(tx, scope, !!this.#services.relay),
		);
	}

	send(claims: AccessClaims, input: MailSendInput, caller: Caller): Promise<MailSendResult> {
		return withPermission(this.#services.db, claims, 'mail.write', async (tx, scope) => {
			await this.#withinLimit(tx, scope.tenantId, input.to.length);
			const { tenant, enqueueAll } = await openOutbox(tx, scope.tenantId);
			const suppressed: string[] = [];
			const outboxIds: string[] = [];
			const delay = this.#services.config.MAIL_UNDO_SECONDS ?? 0;
			const createdAt = this.#services.now();
			const dueAt = delay > 0 ? new Date(createdAt.getTime() + delay * 1000) : undefined;
			const compose = await personalComposer(tx, scope, input, tenant.name, createdAt, dueAt);
			const queued = await enqueueAll(input.to, compose);
			for (const [index, receipt] of queued.entries()) {
				if (receipt.suppressed) suppressed.push(input.to[index]);
				else outboxIds.push(receipt.id);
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
}
