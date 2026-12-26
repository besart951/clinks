import { remoteVacations } from '../data/vacations.ts';
import { remoteOrderNotices } from '../data/order-notices.ts';
import { remoteCapacity } from '../data/spitex-capacity.ts';
import { toast } from 'svelte-sonner';
import { ApiClient } from '../data/api-client.ts';
import { RemoteBankImports } from '../data/bank-imports.ts';
import { remoteBookingAdmin } from '../data/booking-admin.ts';
import { remoteContractRepos } from '../data/contracts/repositories.ts';
import { emptySnapshot, WorkspaceCache } from '../data/database.ts';
import { RemoteDocumentShares } from '../data/document-shares.ts';
import { remoteInvoiceSends } from '../data/invoice-delivery.ts';
import { remoteInvoicePdfUrl } from '../data/invoice-files.ts';
import { RemoteMailOutgoing } from '../data/mail-outgoing.ts';
import { RemoteMailSettings } from '../data/mail-settings.ts';
import { remoteMediaAssignments } from '../data/media-assignments.ts';
import { remoteMediaEditorial } from '../data/media-editorial.ts';
import { remoteMediaOffers } from '../data/media-offers.ts';
import { remoteMediaSettings } from '../data/media-settings.ts';
import { RemoteCampaignWorkflow, RemoteNewsletterConsents, RemoteNewsletterForms } from '../data/newsletter.ts';
import { remotePartyMerge } from '../data/parties.ts';
import { RemoteAccountApi } from '../data/remote-account.ts';
import { remoteVisitReserve } from '../data/spitex-reserve.ts';
import { remoteErrorLog } from '../data/error-log.ts';
import { remoteRecordAccess } from '../data/record-access.ts';
import { WorkspaceApi } from '../data/workspace-api.ts';
import { workspaceTable } from '../data/workspace-tables.ts';
import { RemoteAuthGateway } from '../session/remote-auth.ts';
import { SyncEngine } from '../sync/sync-engine.svelte.ts';
import { syncedWorkspaceTables } from '../sync/synced-workspace-tables.ts';
import type { Backend, BackendCore } from './types.ts';

/** The app on the API: accounts through HTTP, the workspace's tables through PowerSync. */
export function createRemoteBackend(core: BackendCore, apiUrl: string): Backend {
	const { localize, platform, context } = core;
	const client = new ApiClient(apiUrl, core.locale, localize);
	const options = { storage: core.storage, localize, seed: emptySnapshot };
	const db = new WorkspaceCache(options, 'clinks.workspace.account.v2');
	const sync = new SyncEngine(
		client,
		(import.meta.env.VITE_POWERSYNC_URL as string | undefined) ?? 'http://localhost:8080',
		{
			changed: (table) => {
				// PowerSync signals changes to our own read projection. Only the API supplies account rights.
				if (table === 'sync_access') {
					if (client.signedIn && core.caller.tenantId()) core.refreshSession(() => auth.loadAccount());
				} else db.touch(workspaceTable(table));
			},
			rejected: (message) => toast.error(message),
		},
	);
	const auth: RemoteAuthGateway = new RemoteAuthGateway(
		client,
		db,
		sync,
		() => new WorkspaceCache(options),
		platform.preferences,
	);
	return {
		db,
		remote: client,
		sync,
		auth,
		account: new RemoteAccountApi(db, core.caller, client, auth),
		api: new WorkspaceApi(syncedWorkspaceTables(sync, context, db), context),
		contracts: remoteContractRepos(client),
		mediaOffers: remoteMediaOffers(client),
		mediaEditorial: remoteMediaEditorial(client),
		mediaAssignments: remoteMediaAssignments(client),
		mediaSettings: remoteMediaSettings(client),
		orderNotices: remoteOrderNotices(client),
		vacations: remoteVacations(client),
		capacity: remoteCapacity(client),
		visitReserves: remoteVisitReserve(client),
		booking: remoteBookingAdmin(client),
		mailSettings: new RemoteMailSettings(client),
		mailOutgoing: new RemoteMailOutgoing(client),
		documentShares: new RemoteDocumentShares(client),
		newsletterForms: new RemoteNewsletterForms(client),
		newsletterConsents: new RemoteNewsletterConsents(client),
		campaignWorkflow: new RemoteCampaignWorkflow(client, () => sync),
		bankImports: new RemoteBankImports(client),
		invoiceSends: remoteInvoiceSends(client),
		invoicePdfUrl: remoteInvoicePdfUrl(client),
		partyMerge: remotePartyMerge(client, () => sync),
		recordAccess: remoteRecordAccess(client, context, platform.preferences),
		errorLog: remoteErrorLog(client, platform.updater.version),
		demo: null,
	};
}
