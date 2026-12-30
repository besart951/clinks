import { viewerNotices } from '../services/media/viewer-mail.ts';
import { viewerCodes } from '../services/media/viewer-codes.ts';
import { patientInvitations } from '../services/media/viewer-invitations.ts';
import { mediaPaymentEvent } from '../services/media/payment-reconcile.ts';
import { cancelOrder, listMediaOrders, openCheckout } from '../services/media/orders.ts';
import { mediaUploads } from '../services/media/uploads.ts';
import { manageStorage } from '../services/media/storage.ts';
import { manageLibrarySettings } from '../services/media/settings.ts';
import { mediaOffers } from '../services/media/offer-administration.ts';
import { viewerAccess } from '../services/media/viewer-access.ts';
import { viewerPlans } from '../services/media/viewer-plans.ts';
import { planAdministration } from '../services/media/plan-writes.ts';
import { mediaCatalog } from '../services/media/catalog-reader.ts';
import { editorialDesk } from '../services/media/editorial-desk.ts';
import { mediaPlayback } from '../services/media/playback.ts';
import { editorialVersion } from '../services/media/core.ts';
import type { Services } from '../services/context.ts';
import type { AccessClaims } from '../tokens.ts';
import type { MediaScope } from '@clinks/domain/media';

export function mediaServices(services: Services) {
	const notices = viewerNotices(services);
	return {
		mediaPaymentEvent: mediaPaymentEvent.bind(null, services),
		cancelOrder: cancelOrder.bind(null, services),
		listMediaOrders: listMediaOrders.bind(null, services),
		openCheckout: openCheckout.bind(null, services),
		...mediaUploads(services),
		manageStorage: manageStorage.bind(null, services),
		manageLibrarySettings: manageLibrarySettings.bind(null, services),
		offers: mediaOffers(services),
		access: {
			...viewerAccess(services),
			...viewerCodes(services, notices.code),
			invite: patientInvitations(services, notices.invite),
		},
		desk: planAdministration(services, notices.plan),
		programs: viewerPlans(services),
		catalog: mediaCatalog(services),
		editorial: editorialDesk(services),
		playback: mediaPlayback(services),
		editorialVersion: (claims: AccessClaims, scope: MediaScope, assetId: string, id: string) =>
			editorialVersion(services.db, claims, scope, assetId, id),
	};
}
