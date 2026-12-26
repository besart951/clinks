import {
	type OfferManagement,
	type OfferSubscription,
	type OfferPause,
	type OfferWrite,
} from '@clinks/contracts/media-offers';
import { type MediaScope } from '@clinks/domain/media';
import type { ApiClient } from './api-client.ts';

export interface MediaOffersRepository {
	list(scope: MediaScope): Promise<OfferManagement>;
	save(scope: MediaScope, input: OfferWrite): Promise<OfferManagement>;
	subscription(scope: MediaScope, input: OfferSubscription): Promise<OfferManagement>;
	pause(scope: MediaScope, input: OfferPause): Promise<OfferManagement>;
}
export function remoteMediaOffers(api: ApiClient): MediaOffersRepository {
	const base = (scope: MediaScope) => '/media/' + scope + '/offers';
	return {
		list: (s) => api.request('GET', base(s)),
		save: (s, input) => api.request('PUT', base(s), input),
		subscription: (s, input) => api.request('PUT', base(s) + '/subscription', input),
		pause: (s, input) => api.request('PUT', base(s) + '/pause', input),
	};
}
