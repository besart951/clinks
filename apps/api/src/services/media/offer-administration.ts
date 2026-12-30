import { inScope, type Tx } from '@clinks/db/scope';
import type { OfferWrite, OfferSubscription, OfferPause } from '@clinks/contracts/media-offers';
import { mediaPermission, type MediaScope } from '@clinks/domain/media';
import type { AccessClaims } from '../../tokens.ts';
import type { Caller, Services } from '../context.ts';
import { withPermission } from '../permissions.ts';
import { audit } from '../audit.ts';
import type { MediaContext } from './access.ts';
import { catalogOffers, manageOffers } from './offer-queries.ts';
import { setSubscription, pauseOffer, saveOffer } from './offer-writes.ts';

type Dependencies = Pick<Services, 'db' | 'now' | 'mediaPayments'>;

export function mediaOffers(services: Dependencies) {
	function change<Input extends { id: string }>(
		action: string,
		update: (tx: Tx, ctx: MediaContext, input: Input, now: Date) => Promise<boolean | void>,
	) {
		return (claims: AccessClaims, scope: MediaScope, input: Input, caller: Caller) =>
			withPermission(services.db, claims, mediaPermission(scope, 'sell'), async (tx, actor) => {
				const { tenantId, userId } = actor;
				const ctx = { tenantId, scope };
				const changed = await update(tx, ctx, input, services.now());
				if (changed !== false) await audit(tx, { tenantId, actorId: userId, action, target: input.id }, caller);
				return manageOffers(tx, actor, scope, services.now());
			});
	}

	return {
		overview(claims: AccessClaims, scope: MediaScope) {
			return withPermission(services.db, claims, mediaPermission(scope, 'sell'), (tx, actor) =>
				manageOffers(tx, actor, scope, services.now()),
			);
		},
		save: change<OfferWrite>('media.offer.versioned', saveOffer),
		subscription: change<OfferSubscription>('media.offer.subscription', setSubscription),
		pause: change<OfferPause>('media.offer.availability', pauseOffer),
		catalog(ctx: MediaContext) {
			return inScope(services.db, { tenantId: ctx.tenantId, userId: null }, (tx) =>
				catalogOffers(tx, ctx, services.now(), !!services.mediaPayments),
			);
		},
	};
}
