import { WorkspaceTransition } from '../data/workspace-transition.ts';
import { workspaceRequests } from '../data/http/workspace.ts';
import { workspaceStore } from '../sync/workspace-store.ts';
import { remotePhones } from '../data/account/phones.ts';
import { remoteAccount } from '../data/account/remote.ts';
import { ApiClient } from '../data/api-client.ts';
import { remoteBookingAdmin } from '../data/booking/admin.ts';
import { remoteContractRepos } from '../data/contracts/repositories.ts';
import { emptySnapshot, WorkspaceCache } from '../data/database.ts';
import { remoteDocumentSharing, remoteSharedFiles } from '../data/documents/shares.ts';
import { remoteDocuments } from '../data/documents/storage.ts';
import { remoteErrorLog } from '../data/error-log.ts';
import { RemoteBankImports } from '../data/finance/bank-imports.ts';
import { remoteInvoiceLinks, remoteInvoiceSends } from '../data/finance/invoice-delivery.ts';
import { remoteInvoicePdfUrl } from '../data/finance/invoice-files.ts';
import { RemoteMailOutgoing } from '../data/mail/outgoing.ts';
import { RemoteMailSettings } from '../data/mail/settings.ts';
import { remoteMediaAssignments } from '../data/media/assignments.ts';
import { remoteMediaEditorial } from '../data/media/editorial.ts';
import { remoteMediaOffers } from '../data/media/offers.ts';
import { sendSignedPart } from '../data/media/part-transport.ts';
import { remoteMediaSettings } from '../data/media/settings.ts';
import { MediaUploads } from '../data/media/upload.ts';
import { remoteTeamMessages } from '../data/messaging/team-messages.ts';
import { remoteNewsletterSignup, remoteNewsletterUnsubscribe } from '../data/newsletter/recipient.ts';
import { RemoteCampaignWorkflow, remoteNewsletterConsents, remoteNewsletterForms } from '../data/newsletter/remote.ts';
import { remotePartyMerge } from '../data/parties/directory.ts';
import { remoteRecordAccess } from '../data/record-access.ts';
import { remoteCapacity } from '../data/spitex/capacity.ts';
import { remoteOrderNotices } from '../data/spitex/order-notices.ts';
import { remoteVisitReserve } from '../data/spitex/reserve.ts';
import { remoteVacations } from '../data/time/vacations.ts';
import { createWorkspaceApi } from '../data/workspace-api.ts';
import { workspaceTable } from '../data/workspace-tables.ts';
import { RemoteAuthGateway } from '../session/remote-auth.ts';
import { RemoteTenantSession } from '../session/tenant-session.ts';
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
					if (client.signedIn && core.caller.tenantId()) core.refreshSession(() => tenants.loadAccount());
					return;
				}
				const collection = workspaceTable(table);
				if (collection !== null) db.touch(collection);
			},
			rejected: core.rejected,
		},
	);

	const transition = new WorkspaceTransition(() => client.localError('error.ws.unavailable'));
	const tenants = new RemoteTenantSession(client, db, sync, () => new WorkspaceCache(options), transition);
	const workspace = workspaceRequests(client, transition);
	const store = workspaceStore(sync, transition);
	const auth = new RemoteAuthGateway(client, tenants, platform.preferences);
	return {
		db,
		serverSession: client,
		collaborationToken: () => workspace.accessToken(),
		mediaUploads: (scope) => new MediaUploads(workspace, scope, context, sendSignedPart),
		documents: remoteDocuments(workspace, localize),
		sync,
		auth,
		phones: remotePhones(workspace),
		teamMessages: remoteTeamMessages(workspace),
		account: remoteAccount({ db, caller: core.caller, client: workspace, refreshAccount: () => tenants.loadAccount() }),
		api: createWorkspaceApi(syncedWorkspaceTables(store, context, db), context),
		contracts: remoteContractRepos(workspace),
		mediaOffers: remoteMediaOffers(workspace),
		mediaEditorial: remoteMediaEditorial(workspace),
		mediaAssignments: remoteMediaAssignments(workspace),
		mediaSettings: remoteMediaSettings(workspace),
		orderNotices: remoteOrderNotices(workspace),
		vacations: remoteVacations(workspace),
		capacity: remoteCapacity(workspace),
		visitReserves: remoteVisitReserve(workspace),
		booking: remoteBookingAdmin(workspace),
		mailSettings: new RemoteMailSettings(workspace),
		mailOutgoing: new RemoteMailOutgoing(workspace),
		documentShares: { ...remoteDocumentSharing(workspace), ...remoteSharedFiles(client.recipient) },
		newsletterForms: { ...remoteNewsletterForms(workspace), ...remoteNewsletterSignup(client.recipient) },
		newsletterConsents: { ...remoteNewsletterConsents(workspace), ...remoteNewsletterUnsubscribe(client.recipient) },
		campaignWorkflow: new RemoteCampaignWorkflow(workspace, () => sync),
		bankImports: new RemoteBankImports(workspace),
		invoiceSends: { ...remoteInvoiceSends(workspace), ...remoteInvoiceLinks(client.recipient) },
		invoicePdfUrl: remoteInvoicePdfUrl(workspace),
		partyMerge: remotePartyMerge(workspace, () => sync),
		recordAccess: remoteRecordAccess(workspace, context, platform.preferences),
		errorLog: remoteErrorLog(workspace, platform.updater.version),
		demo: null,
	};
}
