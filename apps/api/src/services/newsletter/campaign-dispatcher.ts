import type { Db } from '@clinks/db/client';
import { inScope, type Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import type { Services } from '../context.ts';
import { openOutbox } from '../mail/outbox.ts';
import { refreshCampaignStats } from './campaign-stats.ts';
import { campaignAudience } from './campaign-audience.ts';
import { campaignComposer, type CampaignLinks } from './campaign-message.ts';
import { findCampaign } from './campaign-record.ts';

type Dependencies = Pick<Services, 'db' | 'now'> & CampaignLinks;
/**
 * Sends due campaigns: each becomes one outbox mail per recipient (the outbox throttles the sending), then counts as
 * sent. Runs on the worker's timer and claims campaigns with SKIP LOCKED, so several API instances share the work.
 */
export class CampaignDispatcher {
	readonly #services: Dependencies;
	constructor(services: Dependencies) {
		this.#services = services;
	}

	async dispatch(): Promise<number> {
		const now = this.#services.now();
		const due = await claimDue(this.#services.db, now);
		let handled = 0;
		for (const row of due) {
			try {
				const sent = await inScope(this.#services.db, { tenantId: row.tenantId, userId: null }, (tx) =>
					this.#send(tx, row, now),
				);
				if (sent) handled++;
			} catch (error) {
				console.error(JSON.stringify({ event: 'mail.campaign_failed', errorType: (error as Error)?.name ?? 'Error' }));
			}
		}
		return handled;
	}

	async #send(tx: Tx, claim: CampaignClaim, now: Date) {
		const { tenantId, campaignId } = claim;
		const campaign = await findCampaign(tx, campaignId, true);
		// Hold the campaign lock first, as in withdraw and schedule. A new due
		// date or another worker's lease must survive an obsolete claim.
		const owned = await tx
			.deleteFrom('auth.campaignQueue')
			.where('tenantId', '=', tenantId)
			.where('campaignId', '=', campaignId)
			.where('lockedUntil', '=', claim.lockedUntil)
			.where('dueAt', '<=', now)
			.returning('campaignId')
			.executeTakeFirst();
		if (!owned || campaign?.status !== 'scheduled') return false;
		const { recipients } = await campaignAudience(tx, campaign.audienceLabels);
		const { tenant, enqueueAll } = await openOutbox(tx, tenantId);
		const compose = await campaignComposer(tx, this.#services, tenantId, tenant, campaign);
		await enqueueAll(recipients, (recipient) => compose(recipient, { partyId: recipient.id, campaignId }));
		await tx.updateTable('campaigns').set({ status: 'sent', sentAt: now }).where('id', '=', campaignId).execute();
		await refreshCampaignStats(tx, campaignId, now);

		return true;
	}
}

type CampaignClaim = { campaignId: string; tenantId: string; lockedUntil: Date };
/** Leases due campaigns with SKIP LOCKED; each worker deletes its row inside the tenant transaction once handled. */
async function claimDue(db: Db, now: Date) {
	const lockUntil = new Date(now.getTime() + 5 * 60_000);
	const { rows } = await sql<CampaignClaim>`
		UPDATE auth.campaign_queue SET locked_until = ${lockUntil}
		WHERE campaign_id IN (
			SELECT campaign_id FROM auth.campaign_queue
			WHERE due_at <= ${now} AND (locked_until IS NULL OR locked_until < ${now})
			ORDER BY due_at LIMIT 20
			FOR UPDATE SKIP LOCKED
		)
		RETURNING campaign_id, tenant_id, locked_until`.execute(db);
	return rows;
}
