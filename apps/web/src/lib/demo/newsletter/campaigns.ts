import type { AudienceView } from '@clinks/contracts/newsletter';
import { campaignChecks, mayApprove } from '@clinks/domain/campaigns';
import { type CampaignId, type TenantId, type UserId } from '@clinks/domain/ids';
import type { Campaign, CampaignStatus } from '@clinks/domain/mail';
import { type TableTransaction } from '../../data/database.ts';
import type { CampaignWorkflowService } from '../../data/newsletter/repositories.ts';
import { appendAudit, type RequestContext } from '../../data/repository.ts';
import { activeMembers } from '../account/active-members.ts';
import { allowedCaller, mockError } from '../repository.ts';
import { campaignAudience } from './targeting.ts';

/** The campaign workflow (API newsletter/campaigns.ts); the demo «sends» at once when a campaign is due. */
export class MockCampaignWorkflow implements CampaignWorkflowService {
	readonly #db: TableTransaction;
	readonly #context: RequestContext;

	constructor(db: TableTransaction, context: RequestContext) {
		this.#db = db;
		this.#context = context;
	}

	audience(id: CampaignId): Promise<AudienceView> {
		return this.#db.request(() => {
			const { tenantId } = allowedCaller(this.#context, 'mail.read');
			const campaign = this.#campaign(id, tenantId);
			return campaignAudience(this.#db, this.#context, tenantId, campaign.audienceLabels);
		});
	}

	review(id: CampaignId) {
		return this.#step(id, ['draft'], 'review', (campaign, tenantId, actorId) => {
			const reached = campaignAudience(this.#db, this.#context, tenantId, campaign.audienceLabels).count;
			if (campaignChecks(campaign, reached).some((check) => check.level === 'error'))
				throw mockError(this.#context, 'validation', 'error.ws.campaign_not_ready');
			return { submittedBy: actorId };
		});
	}

	withdraw(id: CampaignId) {
		return this.#step(id, ['review', 'approved', 'scheduled'], 'draft', () => ({
			approvedBy: null,
			scheduledAt: null,
			submittedBy: null,
		}));
	}

	approve(id: CampaignId) {
		return this.#step(id, ['review'], 'approved', (campaign, tenantId, actorId) => {
			if (!mayApprove(campaign, actorId, activeMembers(this.#db, tenantId, 'mail.write').length))
				throw mockError(this.#context, 'forbidden', 'error.ws.campaign_second_person');
			return { approvedBy: actorId };
		});
	}

	schedule(id: CampaignId, at: string | null) {
		return this.#step(id, ['approved'], 'scheduled', (campaign, tenantId) => {
			if (at && new Date(at).getTime() < Date.now() - 60_000)
				throw mockError(this.#context, 'validation', 'error.ws.campaign_in_past');
			if (at) return { scheduledAt: at };
			// «Jetzt senden»: nothing leaves the browser; the numbers are what the server would count.
			const recipients = campaignAudience(this.#db, this.#context, tenantId, campaign.audienceLabels).count;
			const now = new Date().toISOString();
			return {
				status: 'sent' as const,
				scheduledAt: now,
				sentAt: now,
				stats: { recipients, sent: recipients, bounced: 0, unsubscribes: 0 },
			};
		});
	}

	step(id: CampaignId, step: 'review' | 'withdraw' | 'approve' | 'test'): Promise<void> {
		return this[step](id).then(() => undefined);
	}

	/** The demo has no outbox: the test copy is not sent anywhere. */
	test(id: CampaignId): Promise<void> {
		return this.#db.request(() => {
			const { tenantId } = allowedCaller(this.#context, 'mail.write');
			this.#campaign(id, tenantId);
		});
	}

	#step(
		id: CampaignId,
		from: CampaignStatus[],
		to: CampaignStatus,
		change: (campaign: Campaign, tenantId: TenantId, actorId: UserId) => Partial<Campaign>,
	): Promise<void> {
		return this.#db.request(() => {
			const { tenantId, actorId } = allowedCaller(this.#context, 'mail.write');
			const campaign = this.#campaign(id, tenantId);
			if (!from.includes(campaign.status)) throw mockError(this.#context, 'conflict', 'error.ws.campaign_wrong_step');
			Object.assign(campaign, { status: to }, change(campaign, tenantId, actorId), {
				revision: campaign.revision + 1,
				updatedAt: new Date().toISOString(),
			});
			appendAudit(this.#db, {
				tenantId: campaign.tenantId,
				actorId,
				action: 'campaign.updated',
				target: { kind: 'campaign', id: campaign.id, label: campaign.name },
			});
		}, ['campaigns', 'audit']);
	}

	#campaign(id: CampaignId, tenantId: TenantId) {
		const campaign = this.#db.table('campaigns').find((row) => row.id === id && row.tenantId === tenantId);
		if (!campaign) throw mockError(this.#context, 'not_found', 'error.ws.not_found');
		return campaign;
	}
}
