import type { VacationDecision } from '../data/vacations.ts';
import type { OrderNoticeRepository } from '../data/order-notices.ts';
import type { CapacityRepository } from '../data/spitex-capacity.ts';
import type { ContractRepos } from '../data/contracts/repositories.ts';
import type { AccountOperations, Caller } from '../data/account.ts';
import type { ApiClient } from '../data/api-client.ts';
import type { BankImportsService } from '../data/bank-imports.ts';
import type { BookingAdminRepository } from '../data/booking-admin.ts';
import type { StorageLike, WorkspaceCache } from '../data/database.ts';
import type { DocumentSharesService } from '../data/document-shares.ts';
import type { InvoiceSendsPort } from '../data/invoice-delivery.ts';
import type { InvoicePdfUrl } from '../data/invoice-files.ts';
import type { MailOutgoingService } from '../data/mail-outgoing.ts';
import type { MailSettingsService } from '../data/mail-settings.ts';
import type { MediaAssignmentRepository } from '../data/media-assignments.ts';
import type { MediaEditorialRepository } from '../data/media-editorial.ts';
import type { MediaOffersRepository } from '../data/media-offers.ts';
import type { MediaSettingsRepository } from '../data/media-settings.ts';
import type { NetworkSimulator } from '../data/network.svelte.ts';
import type { CampaignWorkflowService, NewsletterConsentsService, NewsletterFormsService } from '../data/newsletter.ts';
import type { PartyMerge } from '../data/parties.ts';
import type { ErrorLog } from '../data/error-log.ts';
import type { RecordAccessLog } from '../data/record-access.ts';
import type { RequestContext } from '../data/repository.ts';
import type { VisitReserveRepository } from '../data/spitex-reserve.ts';
import type { WorkspaceApi } from '../data/workspace-api.ts';
import type { Platform } from '../platform/types.ts';
import type { AuthGateway } from '../session/auth-gateway.ts';
import type { SyncEngine } from '../sync/sync-engine.svelte.ts';

/** What the workspace hands a backend when it starts: the platform, the translator and who is calling. */
export interface BackendCore {
	platform: Platform;
	storage: StorageLike | null;
	network: NetworkSimulator;
	locale: () => string;
	localize: (key: string) => string;
	caller: Caller;
	refreshSession: (reload: () => Promise<unknown>) => void;
	context: RequestContext;
}

/** What only the demo has: its sign-in password, and links that would otherwise arrive by mail. */
export interface DemoControls {
	password: string;
	/** The token of the unsubscribe link a campaign mail would carry. */
	unsubscribeToken(partyId: string, campaignId: string | null, email: string): string;
}

/**
 * Everything that answers the app's requests. `backend/remote.ts` builds it on the API and PowerSync,
 * `demo/backend.ts` in the browser; only one of them is ever loaded (`backend/load.ts`).
 */
export interface Backend {
	db: WorkspaceCache;
	remote: ApiClient | null;
	sync: SyncEngine | null;
	account: AccountOperations;
	auth: AuthGateway;
	api: WorkspaceApi;
	contracts: ContractRepos;
	mediaOffers: MediaOffersRepository;
	mediaEditorial: MediaEditorialRepository;
	mediaAssignments: MediaAssignmentRepository;
	mediaSettings: MediaSettingsRepository;
	orderNotices: OrderNoticeRepository;
	vacations: VacationDecision;
	capacity: CapacityRepository;
	visitReserves: VisitReserveRepository;
	booking: BookingAdminRepository;
	mailSettings: MailSettingsService;
	mailOutgoing: MailOutgoingService;
	documentShares: DocumentSharesService;
	newsletterForms: NewsletterFormsService;
	newsletterConsents: NewsletterConsentsService;
	campaignWorkflow: CampaignWorkflowService;
	bankImports: BankImportsService;
	invoiceSends: InvoiceSendsPort;
	invoicePdfUrl: InvoicePdfUrl;
	partyMerge: PartyMerge;
	recordAccess: RecordAccessLog;
	errorLog: ErrorLog;
	demo: DemoControls | null;
}

export type BackendFactory = (core: BackendCore) => Backend;
