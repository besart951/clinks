import { toast } from 'svelte-sonner';
import type { CampaignId, LabelId, PartyId } from '@clinks/domain/ids';
import { partyRoleAccess } from '@clinks/domain/party-roles';
import { matchesLabels } from '@clinks/domain/contact-labels';
import { loadLabelCatalog, namedLabels, type LabelCatalog } from '../contacts/contact-labels.ts';
import type { AudienceView } from '@clinks/contracts/newsletter';
import type { Campaign, CampaignStats } from '@clinks/domain/mail';
import { loadPartyViews, partyTableNames, type PartyView } from '../../data/parties.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';
import { newsletterAddress } from '@clinks/domain/party-contactable';
import { campaignChecks } from '@clinks/domain/campaigns';
import { placeholderRecipient, type PlaceholderRecipient } from '@clinks/domain/placeholders';

type CampaignFields = Pick<Campaign, 'name' | 'subject' | 'previewText' | 'body' | 'audienceLabels'>;
type WorkflowStep = 'review' | 'withdraw' | 'approve';

/** Who a campaign reaches, as the server composes it: the address it goes to and what fills the placeholders. */
export type CampaignRecipient = PlaceholderRecipient & { id: PartyId; email: string };

/**
 * One campaign: editing (synced, content only), checks, and the workflow draft → review → approved → scheduled/sent,
 * whose steps the server takes (four-eyes rule, audience at sending).
 */
export class CampaignEditorModel {
	readonly resource: Resource<{
		campaign: Campaign;
		contacts: PartyView[];
		audience: AudienceView;
		catalog: LabelCatalog;
	}>;
	value = $state<CampaignFields>({ name: '', subject: '', previewText: '', body: '', audienceLabels: [] });
	scheduleAt = $state('');
	busy = $state(false);
	#initial = $state('');
	#workspace: Workspace;

	dirty = $derived(JSON.stringify(this.value) !== this.#initial);

	constructor(workspace: Workspace, id: CampaignId) {
		this.#workspace = workspace;
		this.resource = new Resource(workspace.db, ['campaigns', ...partyTableNames, 'labelGroups', 'labels'], async () => {
			const [campaign, contacts, audience, rawCatalog] = await Promise.all([
				workspace.api.campaigns.get(id),
				loadPartyViews(workspace).catch(() => []),
				workspace.campaignWorkflow.audience(id).catch(() => ({ count: 0, suppressed: 0 })),
				loadLabelCatalog(workspace),
			]);
			// Health-role labels (client/patient) are never selectable as a campaign audience.
			const groups = rawCatalog.groups.filter((group) => !group.role || !partyRoleAccess[group.role].health);
			const catalog: LabelCatalog = {
				groups,
				byId: new Map(groups.flatMap((group) => group.options).map((option) => [option.id, option])),
			};
			if (!this.dirty || this.#initial === '') this.#reset(campaign);
			return { campaign, contacts, audience, catalog };
		});
	}

	/** How many subscribed contacts carry an option; the campaign reaches only those who subscribed. */
	audienceCount(id: LabelId): number {
		return this.#subscribed().filter(({ contact }) => contact.party.labels.includes(id)).length;
	}

	/** The audience's options by name, for the header. */
	get audienceNames(): string {
		const catalog = this.resource.data?.catalog;
		return catalog
			? namedLabels(catalog, this.value.audienceLabels)
					.map((label) => label.name)
					.join(', ')
			: '';
	}

	/** Subscribed contacts with the labels (blocked addresses are left out by the server when sending). */
	get recipients(): CampaignRecipient[] {
		const byId = this.resource.data?.catalog.byId;
		const groupOf = (id: LabelId) => byId?.get(id)?.groupId;
		const labels = this.value.audienceLabels;
		return labels.length === 0
			? []
			: this.#subscribed()
					.filter(({ contact }) => matchesLabels(contact.party.labels, labels, groupOf))
					.map(({ contact, email }) => ({
						...placeholderRecipient(contact.aggregate.identity),
						id: contact.id,
						email,
					}));
	}

	get checks() {
		return campaignChecks(this.value, this.recipients.length);
	}

	get editable() {
		const status = this.resource.data?.campaign.status;
		return this.#workspace.session.can('mail.write') && (status === 'draft' || status === 'review');
	}

	/** Who sent it to review sees «Wartet auf Freigabe»; the server decides whether they may approve it themselves. */
	get submittedByMe() {
		return this.resource.data?.campaign.submittedBy === this.#workspace.session.user?.id;
	}

	/** Patient or client status is health data: the editor reminds that only consenting contacts are reached. */
	get healthData() {
		return this.#workspace.session.hasModule('physio') || this.#workspace.session.hasModule('spitex');
	}

	async save() {
		const campaign = this.resource.data?.campaign;
		if (!campaign) return null;
		this.busy = true;
		const saved = await this.#workspace.run(
			() => this.#workspace.api.campaigns.update(campaign.id, campaign.revision, $state.snapshot(this.value)),
			{ success: 'ui.ws.campaign.saved' },
		);
		if (saved) this.#reset(saved);
		this.busy = false;
		return saved;
	}

	async step(step: WorkflowStep) {
		const campaign = this.resource.data?.campaign;
		if (!campaign) return;
		if (step === 'review' && this.checks.some((check) => check.level === 'error')) {
			toast.error(this.#workspace.t('ui.ws.campaign.fix_errors'));
			return;
		}
		const { session, api } = this.#workspace;
		const actor = session.callerId();
		const tenant = session.tenantId;
		const sameSession = () => actor === session.callerId() && tenant === session.tenantId;
		if (this.dirty && (!(await this.save()) || !sameSession())) return;
		const done = await this.#run(
			() => this.#workspace.campaignWorkflow.step(campaign.id, step),
			`ui.ws.campaign.step_${step}`,
		);
		if (!done || step !== 'review' || !sameSession()) return;
		try {
			const people = await api.people();
			if (!sameSession()) return;
			await api.notify(
				people.map((person) => person.id),
				'system',
				{ key: 'ui.ws.notification.campaign_review', params: { target: campaign.name } },
				`/mail/campaigns/${campaign.id}`,
			);
		} catch (error) {
			// Submission already succeeded. Only report delivery errors to the original session.
			if (sameSession()) toast.error(this.#workspace.message(error));
		}
	}

	/** «Planen» at the chosen time, or «Jetzt senden». */
	schedule(now: boolean) {
		const campaign = this.resource.data?.campaign;
		if (!campaign) return;
		const date = now ? null : new Date(this.scheduleAt);
		if (date && !Number.isFinite(date.getTime())) {
			toast.error(this.#workspace.t('ui.ws.validation.required'));
			return;
		}
		const at = date?.toISOString() ?? null;
		return this.#run(
			() => this.#workspace.campaignWorkflow.schedule(campaign.id, at),
			now ? 'ui.ws.campaign.step_send' : 'ui.ws.campaign.step_schedule',
		);
	}

	sendTest() {
		const campaign = this.resource.data?.campaign;
		if (!campaign) return;
		return this.#run(() => this.#workspace.campaignWorkflow.step(campaign.id, 'test'), 'ui.ws.campaign.test_sent', {
			email: this.#workspace.session.user?.email ?? '',
		});
	}

	async #run(action: () => Promise<void>, success: string, successParams?: Record<string, string>) {
		this.busy = true;
		try {
			await action();
			toast.success(this.#workspace.t(success, successParams));
			return true;
		} catch (error) {
			toast.error(this.#workspace.message(error));
			return false;
		} finally {
			this.busy = false;
		}
	}

	/** The subscribed contacts and the address a newsletter reaches each at. */
	#subscribed(): { contact: PartyView; email: string }[] {
		return (this.resource.data?.contacts ?? []).flatMap((contact) => {
			const email = newsletterAddress(contact.aggregate);
			return email ? [{ contact, email }] : [];
		});
	}

	#reset(campaign: Campaign) {
		this.value = {
			name: campaign.name,
			subject: campaign.subject,
			previewText: campaign.previewText,
			body: campaign.body,
			audienceLabels: [...campaign.audienceLabels],
		};
		this.#initial = JSON.stringify(this.value);
		const inTwoDays = new Date(Date.now() + 2 * 86_400_000);
		inTwoDays.setHours(9, 0, 0, 0);
		// datetime-local expects the wall time in the same browser zone used by schedule().
		const local = campaign.scheduledAt ? new Date(campaign.scheduledAt) : inTwoDays;
		this.scheduleAt = new Date(local.getTime() - local.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
	}
}

/** The workflow fields of a new campaign; the server sets them from here on (sync ignores them on upload). */
const unsent = {
	status: 'draft' as const,
	scheduledAt: null,
	sentAt: null,
	approvedBy: null,
	submittedBy: null,
	stats: { recipients: 0, sent: 0, bounced: 0, unsubscribes: 0 } satisfies CampaignStats,
};

export class CampaignListModel {
	readonly resource: Resource<Campaign[]>;
	/** To name each campaign's audience. */
	readonly catalog: Resource<LabelCatalog>;
	#workspace: Workspace;

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
		this.resource = new Resource(workspace.db, ['campaigns'], async () =>
			(await workspace.api.campaigns.list()).sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)),
		);
		this.catalog = new Resource(workspace.db, ['labelGroups', 'labels'], () => loadLabelCatalog(workspace));
	}

	connect() {
		const stops = [this.resource.connect(), this.catalog.connect()];
		return () => stops.forEach((stop) => stop());
	}

	/** «Region: Biel, Newsletter», or a dash without labels. */
	audienceOf(campaign: Campaign): string {
		const catalog = this.catalog.data;
		const names = catalog ? namedLabels(catalog, campaign.audienceLabels).map((label) => label.name) : [];
		return names.join(', ') || '—';
	}

	create() {
		return this.#workspace.run(() =>
			this.#workspace.api.campaigns.create({
				name: this.#workspace.t('ui.ws.campaign.untitled'),
				subject: '',
				previewText: '',
				body: this.#workspace.t('ui.ws.campaign.default_body'),
				audienceLabels: [],
				...unsent,
			}),
		);
	}

	async duplicate(campaign: Campaign) {
		return this.#workspace.run(
			() =>
				this.#workspace.api.campaigns.create({
					...campaign,
					name: this.#workspace.t('ui.ws.campaign.copy_of', { name: campaign.name }),
					...unsent,
				}),
			{ success: 'ui.ws.campaign.duplicated' },
		);
	}

	async remove(campaign: Campaign) {
		const api = this.#workspace.api.campaigns;
		await this.#workspace.run(() => api.remove(campaign.id), {
			success: 'ui.ws.campaign.deleted',
			undo: () => api.restore(campaign),
		});
	}
}
