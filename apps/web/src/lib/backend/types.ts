import type { VacationDecision } from '../data/time/vacations.ts';
import type { OrderNoticeRepository } from '../data/spitex/order-notices.ts';
import type { CapacityRepository } from '../data/spitex/capacity.ts';
import type { ContractRepos } from '../data/contracts/repositories.ts';
import type { AccountOperations, Caller } from '../data/account.ts';
import type { MediaUploadFactory } from '../data/media/upload.ts';
import type { DocumentStorage } from '../data/documents/files.ts';
import type { SessionTokens } from '../data/http.ts';
import type { BankImportsService } from '../data/finance/bank-imports.ts';
import type { BookingAdminRepository } from '../data/booking/admin.ts';
import type { StorageLike, WorkspaceCache } from '../data/database.ts';
import type { DocumentSharesService } from '../data/documents/shares.ts';
import type { InvoiceSendsPort } from '../data/finance/invoice-delivery.ts';
import type { InvoicePdfUrl } from '../data/finance/invoice-files.ts';
import type { MailOutgoingService } from '../data/mail/outgoing.ts';
import type { MailSettingsService } from '../data/mail/settings.ts';
import type { MediaAssignmentRepository } from '../data/media/assignments.ts';
import type { MediaEditorialRepository } from '../data/media/editorial.ts';
import type { MediaOffersRepository } from '../data/media/offers.ts';
import type { MediaSettingsRepository } from '../data/media/settings.ts';
import type { NetworkSimulator } from '../data/network.svelte.ts';
import type {
	CampaignWorkflowService,
	NewsletterConsentsService,
	NewsletterFormsService,
} from '../data/newsletter/repositories.ts';
import type { PartyMerge } from '../data/parties/directory.ts';
import type { ErrorLog } from '../data/error-log.ts';
import type { RecordAccessLog } from '../data/record-access.ts';
import type { RequestContext } from '../data/repository.ts';
import type { VisitReserveRepository } from '../data/spitex/reserve.ts';
import type { WorkspaceApi } from '../data/workspace-api.ts';
import type { Platform } from '../platform/types.ts';
import type { TeamMessages } from '../data/messaging/team-messages.ts';
import type { PhoneDevices } from '../data/account/phones.ts';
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
	rejected(message: string): void;
	refreshSession: (reload: () => Promise<unknown>) => void;
	context: RequestContext;
}

/** What only the demo has: its sign-in password, and links that would otherwise arrive by mail. */
export interface DemoControls {
	password: string;
	/** The token of the unsubscribe link a campaign mail would carry. */
	unsubscribeToken(partyId: string, campaignId: string | null, email: string): string;
}

/** What screens can observe and wait for. Only the sync adapter opens the local database. */
export type SyncStatus = Readonly<
	Pick<
		SyncEngine,
		| 'transfers'
		| 'connected'
		| 'uploading'
		| 'downloading'
		| 'lastSyncedAt'
		| 'pendingWrites'
		| 'error'
		| 'uploaded'
		| 'pendingCount'
		| 'waitForFirstSync'
	>
>;

/** The capabilities that are safe to pass through to a signed-in or public view. */
export interface WorkspaceServices {
	serverSession: Pick<SessionTokens, 'signedIn'> | null;
	collaborationToken: (() => Promise<string | null>) | null;
	mediaUploads: MediaUploadFactory | null;
	sync: SyncStatus | null;
	account: AccountOperations;
	auth: AuthGateway;
	teamMessages: TeamMessages | null;
	phones: PhoneDevices | null;
	api: WorkspaceApi;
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
	partyMerge: PartyMerge;
	recordAccess: RecordAccessLog;
	errorLog: ErrorLog;
	demo: DemoControls | null;
}

/** The composition root keeps storage and the raw delivery ports private. */
export interface Backend extends WorkspaceServices {
	db: WorkspaceCache;
	documents: DocumentStorage;
	contracts: ContractRepos;
	invoiceSends: InvoiceSendsPort;
	invoicePdfUrl: InvoicePdfUrl;
}

export type BackendFactory = (core: BackendCore) => Backend;
