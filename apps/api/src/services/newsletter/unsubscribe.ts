import type { UnsubscribeView } from '@clinks/contracts/newsletter';
import { inScope, type Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import { timingSafeEqual } from 'node:crypto';
import { base32Uuid, uuidFromBase32 } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import { enforceRateLimit } from '../../rate-limit.ts';
import { audit } from '../audit.ts';
import type { Caller, Services, WithSecrets } from '../context.ts';
import { recordConsent } from './consents.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'limiter'> & WithSecrets<'open' | 'mac'>;

const linkContext = 'newsletter-unsubscribe-v2';

interface UnsubscribeTarget {
	tenantId: string;
	partyId: string;
	campaignId: string | null;
	email: string | null;
}

/** Authenticated, encrypted destination: a link remains valid after contact edits and merges. */
export function unsubscribeToken(services: WithSecrets<'seal'>, target: UnsubscribeTarget & { email: string }) {
	return services.secrets.seal(JSON.stringify(target), linkContext);
}

async function readUnsubscribeToken(
	services: WithSecrets<'open' | 'mac'>,
	token: string,
): Promise<UnsubscribeTarget | null> {
	if (token.includes('.')) {
		try {
			return JSON.parse(await services.secrets.open(token, linkContext)) as UnsubscribeTarget;
		} catch {
			return null;
		}
	}
	// Already-delivered links carried only identifiers and a MAC. Resolve their exact destination from the outbox.
	const match = new RegExp(`^(${base32Uuid})-(${base32Uuid})-(${base32Uuid}|x)-([A-Za-z0-9_-]{22})$`).exec(token);
	if (!match) return null;
	const expected = Buffer.from(services.secrets.mac(`${match[1]}-${match[2]}-${match[3]}`, 'unsubscribe'));
	const given = Buffer.from(match[4]);
	if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
	return {
		email: null,
		tenantId: uuidFromBase32(match[1]),
		partyId: uuidFromBase32(match[2]),
		campaignId: match[3] === 'x' ? null : uuidFromBase32(match[3]),
	};
}

/**
 * The party a link is about today: the one it was made for or, when that one was merged since, the party it went
 * into (the merge's audit entry names both). `null` when the party was deleted.
 */
async function partyBehind(tx: Tx, partyId: string): Promise<{ id: string } | null> {
	let id = partyId;
	for (let merges = 0; merges < 10; merges++) {
		const party = await tx.selectFrom('parties').select('id').where('id', '=', id).forUpdate().executeTakeFirst();
		if (party) return party;
		const merged = await tx
			.selectFrom('audit')
			.select('target')
			.where('action', '=', 'party.merged')
			.where(sql<string>`meta->>'mergedId'`, '=', id)
			.executeTakeFirst();
		if (!merged) return null;
		id = merged.target;
	}
	return null;
}

async function linkAddress(tx: Tx, target: UnsubscribeTarget, partyId: string, token: string) {
	if (target.email) return target.email;
	let query = tx
		.selectFrom('mailOutbox')
		.select(['recipient', 'headers', 'campaignId'])
		.where('partyId', '=', partyId)
		.where('kind', '=', 'campaign');
	if (target.campaignId)
		query = query.where((eb) => eb.or([eb('campaignId', '=', target.campaignId!), eb('campaignId', 'is', null)]));
	const sent = await query.execute();
	const exact = sent.find((row) => row.headers['List-Unsubscribe']?.endsWith('/' + token + '>'));
	if (exact) return exact.recipient.trim().toLowerCase();
	// Retention can erase headers. A single destination for this campaign is still unambiguous.
	const matches = new Set(
		sent
			.filter((row) => target.campaignId && row.campaignId === target.campaignId)
			.map((row) => row.recipient.trim().toLowerCase()),
	);
	if (matches.size === 1) return [...matches][0];
	throw new ApiError(404, 'error.ws.newsletter_link_invalid');
}

async function suppressed(tx: Tx, email: string) {
	return Boolean(
		await tx
			.selectFrom('mailSuppressions')
			.select('address')
			.where('scope', '=', 'newsletter')
			.where('address', '=', email)
			.executeTakeFirst(),
	);
}

/** The recipient's side: the page behind the link, and the one-click POST mail apps send (RFC 8058). */
export class Unsubscribe {
	readonly #services: Dependencies;
	constructor(services: Dependencies) {
		this.#services = services;
	}

	async view(token: string, caller: Caller): Promise<UnsubscribeView> {
		await enforceRateLimit(this.#services.limiter, `unsubscribe-view:${caller.ip ?? 'unknown'}`, 60);
		const target = await this.#target(token);
		return inScope(this.#services.db, { tenantId: target.tenantId, userId: null }, async (tx) => {
			const tenant = await tx
				.selectFrom('tenants')
				.select('name')
				.where('id', '=', target.tenantId)
				.executeTakeFirstOrThrow();
			const party = await partyBehind(tx, target.partyId);
			return {
				tenantName: tenant.name,
				done: !party || (await suppressed(tx, await linkAddress(tx, target, party.id, token))),
			};
		});
	}

	/** Idempotent: a second click (or the mail app and the page both) changes nothing. */
	async unsubscribe(token: string, caller: Caller): Promise<void> {
		await enforceRateLimit(this.#services.limiter, `unsubscribe:${caller.ip ?? 'unknown'}`, 30);
		const target = await this.#target(token);
		return inScope(this.#services.db, { tenantId: target.tenantId, userId: null }, async (tx) => {
			const party = await partyBehind(tx, target.partyId);
			if (!party) return;
			const email = await linkAddress(tx, target, party.id, token);
			if (await suppressed(tx, email)) return;
			const campaign = target.campaignId
				? await tx.selectFrom('campaigns').select('id').where('id', '=', target.campaignId).executeTakeFirst()
				: null;
			await recordConsent(
				tx,
				{
					tenantId: target.tenantId,
					partyId: party.id,
					email,
					status: 'unsubscribed',
					source: 'unsubscribe_link',
					campaignId: campaign ? target.campaignId : null,
				},
				this.#services.now(),
			);
			await audit(
				tx,
				{ action: 'newsletter.unsubscribed', actorId: null, tenantId: target.tenantId, target: party.id },
				caller,
			);
		});
	}

	/** The optional «Warum?» after unsubscribing; kept in the audit log (the consent log is never rewritten). */
	async reason(token: string, reason: string, caller: Caller): Promise<void> {
		await enforceRateLimit(this.#services.limiter, `unsubscribe:${caller.ip ?? 'unknown'}`, 30);
		const target = await this.#target(token);
		if (!reason) return Promise.resolve();
		return inScope(this.#services.db, { tenantId: target.tenantId, userId: null }, async (tx) => {
			await audit(
				tx,
				{
					action: 'newsletter.unsubscribe_reason',
					actorId: null,
					tenantId: target.tenantId,
					target: target.partyId,
					meta: { reason },
				},
				caller,
			);
		});
	}

	async #target(token: string) {
		const target = await readUnsubscribeToken(this.#services, token);
		if (!target) throw new ApiError(404, 'error.ws.newsletter_link_invalid');
		return target;
	}
}
