import type { AudienceView } from '@clinks/contracts/newsletter';
import { type Tx } from '@clinks/db/scope';
import { campaignChecks, mayApprove } from '@clinks/domain/campaigns';
import { type CampaignStatus } from '@clinks/domain/mail';
import type { Permission } from '@clinks/domain/modules';
import { roleGrants } from '@clinks/domain/permissions';
import type { RoleKind } from '@clinks/domain/tenancy';
import { ApiError } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services } from '../context.ts';
import { openOutbox } from '../mail/outbox.ts';
import { type MemberScope, withPermission } from '../permissions.ts';
import { campaignAudience } from './campaign-audience.ts';
import { type CampaignLinks, campaignComposer } from './campaign-message.ts';
import { type StoredCampaign, findCampaign } from './campaign-record.ts';

type CampaignChange = { submittedBy?: string | null; approvedBy?: string | null; scheduledAt?: Date | null };
type Dependencies = Pick<Services, 'db' | 'now'> & CampaignLinks;
/**
 * The newsletter workflow: draft → review → approved → scheduled → sent. Clients edit only the content (sync); every
 * step of the workflow goes through here, so the four-eyes rule and the audience hold.
 */
export class Campaigns {
	readonly #services: Dependencies;
	constructor(services: Dependencies) {
		this.#services = services;
	}

	/** Who it reaches now: subscribed contacts with the labels and an address, minus blocked addresses. */
	audience(claims: AccessClaims, id: string): Promise<AudienceView> {
		return withPermission(this.#services.db, claims, 'mail.read', async (tx) => {
			const campaign = await this.#campaign(tx, id);

			const { recipients, suppressed } = await campaignAudience(tx, campaign.audienceLabels);
			return { count: recipients.length, suppressed };
		});
	}

	review(claims: AccessClaims, id: string, caller: Caller) {
		return this.#step(claims, id, ['draft'], 'review', caller, async (tx, campaign, scope) => {
			const { recipients } = await campaignAudience(tx, campaign.audienceLabels);
			if (campaignChecks(campaign, recipients.length).some((check) => check.level === 'error'))
				throw new ApiError(400, 'error.ws.campaign_not_ready');
			return { submittedBy: scope.userId };
		});
	}

	/** Back to draft from any step before sending; approval and schedule are dropped. */
	withdraw(claims: AccessClaims, id: string, caller: Caller) {
		return this.#step(claims, id, ['review', 'approved', 'scheduled'], 'draft', caller, async (tx) => {
			await tx.deleteFrom('auth.campaignQueue').where('campaignId', '=', id).execute();
			return { approvedBy: null, scheduledAt: null, submittedBy: null };
		});
	}

	approve(claims: AccessClaims, id: string, caller: Caller) {
		return this.#step(claims, id, ['review'], 'approved', caller, async (tx, campaign, scope) => {
			if (!mayApprove(campaign, scope.userId, await writers(tx, scope.tenantId)))
				throw new ApiError(403, 'error.ws.campaign_second_person');
			return { approvedBy: scope.userId };
		});
	}

	/** «Planen» at `at`, or «Jetzt senden» with null: the worker sends it once it is due. */
	schedule(claims: AccessClaims, id: string, at: string | null, caller: Caller) {
		return this.#step(claims, id, ['approved'], 'scheduled', caller, async (tx, _campaign, scope) => {
			const now = this.#services.now();
			const due = at ? new Date(at) : now;
			if (due.getTime() < now.getTime() - 60_000) throw new ApiError(400, 'error.ws.campaign_in_past');
			await tx
				.insertInto('auth.campaignQueue')
				.values({ campaignId: id, tenantId: scope.tenantId, dueAt: due })
				.onConflict((oc) => oc.column('campaignId').doUpdateSet({ dueAt: due, lockedUntil: null }))
				.execute();
			return { scheduledAt: due };
		});
	}

	/** A copy to the caller, marked as a test; it counts for nothing and has no working unsubscribe link. */
	test(claims: AccessClaims, id: string): Promise<void> {
		return withPermission(this.#services.db, claims, 'mail.write', async (tx, scope) => {
			const campaign = await this.#campaign(tx, id);
			const me = await tx
				.selectFrom('users')
				.select(['email', 'firstName', 'lastName'])
				.where('id', '=', scope.userId)
				.executeTakeFirstOrThrow();

			const { tenant, enqueue } = await openOutbox(tx, scope.tenantId);
			const compose = await campaignComposer(tx, this.#services, scope.tenantId, tenant, campaign);
			const displayName = `${me.firstName} ${me.lastName}`.trim() || me.email;
			const mail = await compose({ id: scope.userId, kind: 'person', displayName, ...me }, null);
			await enqueue({ ...mail, subject: `[Test] ${mail.subject}` });
		});
	}

	async #step(
		claims: AccessClaims,
		id: string,
		from: CampaignStatus[],
		to: CampaignStatus,
		caller: Caller,
		change: (tx: Tx, campaign: StoredCampaign, scope: MemberScope) => Promise<CampaignChange>,
	): Promise<void> {
		return withPermission(this.#services.db, claims, 'mail.write', async (tx, scope) => {
			const campaign = await this.#campaign(tx, id, true);
			if (!from.includes(campaign.status)) throw new ApiError(409, 'error.ws.campaign_wrong_step');
			const values = await change(tx, campaign, scope);
			await tx
				.updateTable('campaigns')
				.set((eb) => ({ ...values, status: to, revision: eb('revision', '+', 1), updatedAt: this.#services.now() }))
				.where('id', '=', id)
				.execute();
			await audit(
				tx,
				{ action: `campaign.${to}`, actorId: scope.userId, tenantId: scope.tenantId, target: id },
				caller,
			);
		});
	}

	async #campaign(tx: Tx, id: string, lock = false): Promise<StoredCampaign> {
		const campaign = await findCampaign(tx, id, lock);
		if (!campaign) throw new ApiError(404, 'error.ws.not_found');
		return campaign;
	}
}

/** Active members whose role may write mail: the four-eyes rule applies once there are two. */
async function writers(tx: Tx, tenantId: string) {
	const roles = await tx
		.selectFrom('memberships')
		.innerJoin('roles', 'roles.id', 'memberships.roleId')
		.select(['roles.kind', 'roles.permissions'])
		.where('memberships.tenantId', '=', tenantId)
		.where('memberships.status', '=', 'active')
		.execute();
	return roles.filter((role) =>
		roleGrants({ kind: role.kind as RoleKind, permissions: role.permissions as Permission[] }, 'mail.write'),
	).length;
}
