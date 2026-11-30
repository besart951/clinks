import type { ConsentImportResult, ConsentInput, ConsentView } from '@clinks/contracts/newsletter';
import type { ConsentSource } from '@clinks/db/schema';
import type { Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import { hashSecret, uuid } from '../crypto.ts';
import { ApiError } from '../errors.ts';
import type { AccessClaims } from '../tokens.ts';
import { refreshCampaignStats } from './campaign-stats.ts';
import type { Services } from './context.ts';
import { withPermission } from './permissions.ts';

export interface ConsentEntry {
	tenantId: string;
	partyId: string;
	status: 'subscribed' | 'unsubscribed';
	source: ConsentSource;
	consentText?: string;
	note?: string;
	ipHash?: string | null;
	actorId?: string | null;
	/** An unsubscribe through a campaign's link counts for that campaign. */
	campaignId?: string | null;
}

/**
 * The one way a party's newsletter status changes: the entry is logged for proof, the synced status follows, and
 * the address is blocked for newsletters (unsubscribed) or unblocked again (a new consent).
 */
export async function recordConsent(tx: Tx, entry: ConsentEntry, now: Date) {
	const party = await tx
		.updateTable('parties')
		.set((eb) => ({
			newsletter: entry.status,
			newsletterConsentAt: entry.status === 'subscribed' ? now : null,
			revision: eb('revision', '+', 1),
			updatedAt: now,
		}))
		.where('id', '=', entry.partyId)
		.returning('id')
		.executeTakeFirst();
	if (!party) throw new ApiError(404, 'error.ws.not_found');
	await tx
		.insertInto('newsletterConsents')
		.values({
			id: uuid(),
			tenantId: entry.tenantId,
			partyId: entry.partyId,
			status: entry.status,
			source: entry.source,
			consentText: entry.consentText ?? '',
			note: entry.note ?? '',
			ipHash: entry.ipHash ?? null,
			actorId: entry.actorId ?? null,
			campaignId: entry.campaignId ?? null,
			createdAt: now,
		})
		.execute();
	const emailPoints = await tx
		.selectFrom('party_contact_points')
		.select('value')
		.where('partyId', '=', entry.partyId)
		.where('channel', '=', 'email')
		.orderBy('isPrimary', 'desc')
		.orderBy('createdAt', 'asc')
		.execute();
	const addresses = [...new Set(emailPoints.map((row) => row.value.trim().toLowerCase()).filter(Boolean))];
	for (const address of addresses) {
		if (entry.status === 'unsubscribed')
			await tx
				.insertInto('mailSuppressions')
				.values({ tenantId: entry.tenantId, address, scope: 'newsletter', reason: 'unsubscribed' })
				.onConflict((conflict) => conflict.doNothing())
				.execute();
		if (entry.status === 'subscribed')
			await tx
				.deleteFrom('mailSuppressions')
				.where('address', '=', address)
				.where('scope', '=', 'newsletter')
				.execute();
	}
	if (entry.campaignId) await refreshCampaignStats(tx, entry.campaignId, now);
}

/** The IP of a consent, kept only as a hash per workspace: enough to show it was one person, not who. */
export function ipHash(tenantId: string, ip: string | null) {
	return ip ? hashSecret(`${tenantId}:${ip}`).toString('base64url').slice(0, 22) : null;
}

/** Consent on the party page and by import (mail module). */
export class NewsletterConsents {
	readonly #services: Services;
	constructor(services: Services) {
		this.#services = services;
	}

	history(claims: AccessClaims, partyId: string): Promise<ConsentView[]> {
		return withPermission(this.#services.db, claims, 'contacts.read', async (tx) => {
			const rows = await tx
				.selectFrom('newsletterConsents')
				.leftJoin('users', 'users.id', 'newsletterConsents.actorId')
				.select([
					'newsletterConsents.id',
					'newsletterConsents.status',
					'newsletterConsents.source',
					'newsletterConsents.consentText',
					'newsletterConsents.note',
					'newsletterConsents.createdAt',
					sql<string | null>`nullif(trim(users.first_name || ' ' || users.last_name), '')`.as('actorName'),
				])
				.where('newsletterConsents.partyId', '=', partyId)
				.orderBy('newsletterConsents.createdAt', 'desc')
				.execute();
			return rows.map((row) => ({ ...row, createdAt: new Date(row.createdAt).toISOString() }));
		});
	}

	/** «Einwilligung erfassen» or «Abmelden» on the party page. */
	record(claims: AccessClaims, partyId: string, input: ConsentInput): Promise<void> {
		return withPermission(this.#services.db, claims, 'mail.write', (tx, scope) =>
			recordConsent(
				tx,
				{
					tenantId: scope.tenantId,
					partyId,
					status: input.status,
					source: 'manual',
					note: input.note,
					actorId: scope.userId,
				},
				this.#services.now(),
			),
		);
	}

	/** Consents gathered elsewhere, for parties that exist already; other addresses are reported back. */
	import(claims: AccessClaims, input: { emails: string[]; note: string }): Promise<ConsentImportResult> {
		return withPermission(this.#services.db, claims, 'mail.write', async (tx, scope) => {
			const wanted = [...new Set(input.emails.map((email) => email.trim().toLowerCase()))];
			const matches = await tx
				.selectFrom('party_contact_points')
				.innerJoin('parties', 'parties.id', 'party_contact_points.partyId')
				.select([
					'parties.id as partyId',
					'parties.newsletter as newsletter',
					sql<string>`lower(trim(party_contact_points.value))`.as('email'),
				])
				.where('party_contact_points.channel', '=', 'email')
				.where(sql<boolean>`lower(trim(party_contact_points.value)) = ANY(${wanted})`)
				.execute();
			const known = new Set(matches.map((row) => row.email));
			const byParty = new Map<string, string>();
			for (const row of matches) {
				if (!byParty.has(row.partyId)) byParty.set(row.partyId, row.newsletter);
			}
			const now = this.#services.now();
			for (const [partyId, status] of byParty)
				if (status !== 'subscribed')
					await recordConsent(
						tx,
						{
							tenantId: scope.tenantId,
							partyId,
							status: 'subscribed',
							source: 'import',
							note: input.note,
							actorId: scope.userId,
						},
						now,
					);
			return { subscribed: byParty.size, unknown: wanted.filter((email) => !known.has(email)) };
		});
	}
}
