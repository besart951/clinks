import { labelCatalog } from '../contacts/label-catalog.ts';
import { namedLabels, type LabelCatalog } from '../contacts/contact-labels.ts';
import type { Campaign, CampaignStats } from '@clinks/domain/mail';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';

type CampaignListContext = Pick<Workspace, 'changes' | 'run' | 't'> & {
	readonly api: Pick<Workspace['api'], 'campaigns' | 'labelGroups' | 'labels'>;
};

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
	#workspace: CampaignListContext;

	constructor(workspace: CampaignListContext) {
		this.#workspace = workspace;
		this.resource = new Resource(workspace.changes, ['campaigns'], async () =>
			(await workspace.api.campaigns.list()).sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)),
		);
		this.catalog = labelCatalog(workspace);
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
