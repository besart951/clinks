import type { OfferManagement, OfferView, OfferWrite } from '@clinks/contracts/media-offers';
import type { MediaScope } from '@clinks/domain/media';
import type { MediaOffersRepository } from '../../data/media/offers.ts';
import { InlineAction, type ActionContext } from '../../state/inline-action.svelte.ts';

interface OfferContext extends ActionContext {
	readonly mediaOffers: MediaOffersRepository;
}
export class OfferManagerModel {
	readonly action: InlineAction;
	data = $state.raw<OfferManagement | null>(null);
	editing = $state.raw<OfferView | null | undefined>(undefined);
	constructor(
		private readonly source: OfferContext,
		private readonly scope: MediaScope,
	) {
		this.action = new InlineAction(source);
	}
	get busy() {
		return this.action.busy;
	}
	edit(offer: OfferView | null) {
		if (!this.busy) this.editing = offer;
	}
	cancel() {
		if (!this.busy) this.editing = undefined;
	}
	#run(work: () => Promise<OfferManagement>, close = false) {
		return this.action.run(work, async (result) => {
			const missingSummary = this.data?.subscriptions && !result.subscriptions;
			this.data = result;
			if (close) this.editing = undefined;
			// Older servers only include the subscription overview in the list response.
			if (missingSummary) {
				const complete = await this.source.mediaOffers.list(this.scope);
				if (this.action.active) this.data = complete;
			}
		});
	}
	load() {
		return this.#run(() => this.source.mediaOffers.list(this.scope));
	}
	save(input: OfferWrite) {
		return this.#run(() => this.source.mediaOffers.save(this.scope, input), true);
	}
	toggleSubscription(row: Pick<OfferView, 'id' | 'revision' | 'practiceSubscription'>) {
		return this.#run(() =>
			this.source.mediaOffers.subscription(this.scope, {
				id: row.id,
				revision: row.revision,
				enabled: !row.practiceSubscription,
			}),
		);
	}
	togglePause(row: Pick<OfferView, 'id' | 'revision' | 'paused'>) {
		return this.#run(() =>
			this.source.mediaOffers.pause(this.scope, { id: row.id, revision: row.revision, paused: !row.paused }),
		);
	}
}
