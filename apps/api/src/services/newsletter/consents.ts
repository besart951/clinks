import { consentAddress } from '@clinks/domain/party-contactable';
import type { ConsentImportResult, ConsentInput, ConsentView } from '@clinks/contracts/newsletter';
import type { ConsentSource } from '@clinks/db/schema';
import type { Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import { hashSecret, uuid } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import { refreshCampaignStats } from './campaign-stats.ts';
import type { Services } from '../context.ts';
import { withPermission } from '../permissions.ts';

type Dependencies = Pick<Services, 'db' | 'now'>;

export interface ConsentEntry {
	tenantId: string;
	partyId: string;
	email?: string;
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
		.selectFrom('parties')
		.select(['id', 'newsletter', 'newsletterEmail'])
		.where('id', '=', entry.partyId)
		.forUpdate()
		.executeTakeFirst();
	if (!party) throw new ApiError(404, 'error.ws.not_found');
	if (entry.source === 'import' && party.newsletter === 'subscribed' && party.newsletterEmail === entry.email) return;
	const emailPoints = await tx
		.selectFrom('party_contact_points')
		.select('value')
		.where('partyId', '=', party.id)
		.where('channel', '=', 'email')
		.execute();
	const withdrawing = entry.status === 'unsubscribed';
	const email = consentAddress(
		emailPoints.map((p) => p.value),
		party.newsletterEmail,
		entry,
	);
	if (!email) throw new ApiError(400, 'error.validation', { email: 'error.ws.newsletter_address_required' });
	if (!withdrawing || party.newsletter !== 'subscribed' || !party.newsletterEmail || party.newsletterEmail === email) {
		await tx
			.updateTable('parties')
			.set((eb) => ({
				newsletter: entry.status,
				newsletterEmail: withdrawing ? null : email,
				newsletterConsentAt: withdrawing ? null : now,
				revision: eb('revision', '+', 1),
				updatedAt: now,
			}))
			.where('id', '=', party.id)
			.execute();
	}
	await tx
		.insertInto('newsletterConsents')
		.values({
			id: uuid(),
			tenantId: entry.tenantId,
			partyId: entry.partyId,
			email,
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
	if (withdrawing)
		await tx
			.insertInto('mailSuppressions')
			.values({ tenantId: entry.tenantId, address: email, scope: 'newsletter', reason: 'unsubscribed' })
			.onConflict((conflict) => conflict.doNothing())
			.execute();
	else await tx.deleteFrom('mailSuppressions').where('address', '=', email).where('scope', '=', 'newsletter').execute();
	if (entry.campaignId) await refreshCampaignStats(tx, entry.campaignId, now);
}

/** The IP of a consent, kept only as a hash per workspace: enough to show it was one person, not who. */
export function ipHash(tenantId: string, ip: string | null) {
	return ip ? hashSecret(`${tenantId}:${ip}`).toString('base64url').slice(0, 22) : null;
}

/** Consent on the party page and by import (mail module). */
export class NewsletterConsents {
	readonly #services: Dependencies;
	constructor(services: Dependencies) {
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
					'newsletterConsents.email',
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
					email: input.email,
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
				.select(['parties.id as partyId', sql<string>`lower(trim(party_contact_points.value))`.as('email')])
				.where('party_contact_points.channel', '=', 'email')
				.where(sql<boolean>`lower(trim(party_contact_points.value)) = ANY(${wanted})`)
				.orderBy('party_contact_points.isPrimary', 'desc')
				.orderBy('party_contact_points.createdAt')
				.orderBy('party_contact_points.id')
				.execute();
			const byEmail = new Map<string, (typeof matches)[number]>();
			for (const row of matches) if (!byEmail.has(row.email)) byEmail.set(row.email, row);
			const now = this.#services.now();
			for (const email of wanted) {
				const row = byEmail.get(email);
				if (!row) continue;
				await recordConsent(
					tx,
					{
						tenantId: scope.tenantId,
						partyId: row.partyId,
						email,
						status: 'subscribed',
						source: 'import',
						note: input.note,
						actorId: scope.userId,
					},
					now,
				);
			}
			return { subscribed: byEmail.size, unknown: wanted.filter((email) => !byEmail.has(email)) };
		});
	}
}
