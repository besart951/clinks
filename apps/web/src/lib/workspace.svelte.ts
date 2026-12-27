import type { PageKeys } from './features/shell/page-keys.ts';
import { DocumentFiles } from './data/document-files.ts';
import { InvoiceFiles } from './data/invoice-files.ts';
import { InvoiceDelivery } from './data/invoice-delivery.ts';
import { createContext } from 'svelte';
import { toast } from 'svelte-sonner';
import { roleFor, type AccountOperations } from './data/account.ts';
import { WorkspaceCache, tableNames, type TableName } from './data/database.ts';
import { ApiError } from './data/api-error.ts';
import { NetworkSimulator } from './data/network.svelte.ts';
import type { WorkspaceApi } from './data/workspace-api.ts';
import type { Patchable } from '@clinks/contracts/repository';
import { moduleBooked, roleGrants } from '@clinks/domain/permissions';
import { Translator, type TranslationParams } from './i18n/translator.svelte.ts';
import { Session } from './session/session.svelte.ts';
import type { AuthGateway } from './session/auth-gateway.ts';
import type { ApiClient } from './data/api-client.ts';
import type { RequestContext } from './data/repository.ts';
import type { SyncEngine } from './sync/sync-engine.svelte.ts';
import { ThemeController } from './state/theme.svelte.ts';
import { clearDocumentPreferences } from './features/documents/preferences.ts';
import { mailAlertKey } from './features/mail/mail-alerts.svelte.ts';
import type { Platform } from './platform/types.ts';
import { createWebPlatform } from './platform/web.svelte.ts';
import { browserStorage } from './platform/web-storage.ts';
import type { Backend, BackendFactory, DemoControls } from './backend/types.ts';
import { loadBackend } from './backend/load.ts';

export interface RunOptions {
	success?: string;
	successParams?: TranslationParams;
	undo?: () => Promise<unknown>;
	/** A sheet can show the localized failure beside its controls instead of covering them with a toast. */
	onError?: (message: string) => void;
}

/** Starts the workspace on the backend this build talks to. */
export async function createWorkspace(platform: Platform = createWebPlatform()): Promise<Workspace> {
	return new Workspace(await loadBackend(), platform);
}

/** Everything a screen needs: the backend, the signed-in session and the translator. */
export class Workspace {
	readonly platform: Platform;
	readonly network: NetworkSimulator;
	readonly i18n: Translator;
	readonly theme: ThemeController;
	readonly db: WorkspaceCache;
	readonly account: AccountOperations;
	readonly documentFiles: DocumentFiles;
	readonly invoiceFiles: InvoiceFiles;
	readonly invoiceDelivery: InvoiceDelivery;
	readonly bankImports: Backend['bankImports'];
	readonly contractsRepo: Backend['contracts']['contractsRepo'];
	readonly contractTemplatesRepo: Backend['contracts']['contractTemplatesRepo'];
	readonly userSignatureRepo: Backend['contracts']['userSignatureRepo'];
	readonly mediaOffers: Backend['mediaOffers'];
	readonly orderNotices: Backend['orderNotices'];
	readonly vacations: Backend['vacations'];
	readonly capacity: Backend['capacity'];
	readonly visitReserves: Backend['visitReserves'];
	readonly recordAccess: Backend['recordAccess'];
	readonly errorLog: Backend['errorLog'];
	readonly mediaEditorial: Backend['mediaEditorial'];
	readonly mediaAssignments: Backend['mediaAssignments'];
	readonly mediaSettings: Backend['mediaSettings'];
	readonly booking: Backend['booking'];
	readonly mailSettings: Backend['mailSettings'];
	readonly mailOutgoing: Backend['mailOutgoing'];
	readonly documentShares: Backend['documentShares'];
	readonly newsletterForms: Backend['newsletterForms'];
	readonly newsletterConsents: Backend['newsletterConsents'];
	readonly campaignWorkflow: Backend['campaignWorkflow'];
	readonly partyMerge: Backend['partyMerge'];
	readonly remote: ApiClient | null;
	/** Sign-in, onboarding and invitations: against the API when `VITE_API_URL` is set, otherwise the demo. */
	readonly auth: AuthGateway;
	readonly session: Session;
	readonly api: WorkspaceApi;
	/** The synced local database; null in the demo. */
	readonly sync: SyncEngine | null;
	/** Only in the demo: its sign-in password and what it cannot do (no mail leaves the browser). */
	readonly demo: DemoControls | null;
	readonly persistent: boolean;
	/** The "N" shortcut runs the create action of the page that is open. */
	newAction = $state<(() => void) | null>(null);
	/** The keys of the page in front, e.g. a list's (`features/shell/page-keys.ts`). */
	pageKeys = $state.raw<PageKeys | null>(null);
	versions = $state(Object.fromEntries(tableNames.map((name) => [name, 0])) as { [Name in TableName]: number });

	constructor(createBackend: BackendFactory, platform: Platform = createWebPlatform()) {
		this.platform = platform;
		// In a self-contained demo the database stays reachable even without a network interface.
		const localDemo = import.meta.env.STANDALONE && !import.meta.env.VITE_API_URL;
		this.network = new NetworkSimulator(platform.preferences, localDemo ? 'local' : 'browser');
		this.i18n = new Translator(platform.preferences);
		this.theme = new ThemeController(platform.preferences);
		const storage = browserStorage();
		this.persistent = storage !== null;
		const localize = (key: string) => this.i18n.t(key);
		const caller = { userId: () => this.session.callerId(), tenantId: () => this.session.tenantId, localize };
		const context: RequestContext = {
			tenantId: () => this.session.tenantId,
			actorId: () => this.session.callerId(),
			can: (permission) => roleGrants(roleFor(this.db, this.session.callerId(), this.session.tenantId), permission),
			booked: (module) => {
				const tenant = this.db.table('tenants').find((row) => row.id === this.session.tenantId);
				return tenant ? moduleBooked(tenant, module) : false;
			},
			localize,
		};
		const backend = createBackend({
			platform,
			storage,
			network: this.network,
			locale: () => this.i18n.locale,
			localize,
			caller,
			refreshSession: (reload) => {
				if (this.session.status !== 'authenticated') return;
				void this.run(async () => {
					await reload();
					await this.session.refresh();
				});
			},
			context,
		});
		this.db = backend.db;
		this.remote = backend.remote;
		this.sync = backend.sync;
		this.account = backend.account;
		this.auth = backend.auth;
		this.api = backend.api;
		this.demo = backend.demo;
		this.contractsRepo = backend.contracts.contractsRepo;
		this.contractTemplatesRepo = backend.contracts.contractTemplatesRepo;
		this.userSignatureRepo = backend.contracts.userSignatureRepo;
		this.mediaOffers = backend.mediaOffers;
		this.mediaEditorial = backend.mediaEditorial;
		this.mediaAssignments = backend.mediaAssignments;
		this.mediaSettings = backend.mediaSettings;
		this.orderNotices = backend.orderNotices;
		this.vacations = backend.vacations;
		this.capacity = backend.capacity;
		this.visitReserves = backend.visitReserves;
		this.recordAccess = backend.recordAccess;
		this.errorLog = backend.errorLog;
		this.booking = backend.booking;
		this.mailSettings = backend.mailSettings;
		this.mailOutgoing = backend.mailOutgoing;
		this.documentShares = backend.documentShares;
		this.newsletterForms = backend.newsletterForms;
		this.newsletterConsents = backend.newsletterConsents;
		this.campaignWorkflow = backend.campaignWorkflow;
		this.bankImports = backend.bankImports;
		this.partyMerge = backend.partyMerge;
		this.documentFiles = new DocumentFiles(backend.remote, platform, localize);
		this.invoiceFiles = new InvoiceFiles(backend.invoicePdfUrl, platform.files, localize);
		this.invoiceDelivery = new InvoiceDelivery(backend.invoiceSends, localize);
		this.session = new Session(this.account, this.auth, platform.secure, async (tenantIds) => {
			await Promise.all([platform.offline.clear(), platform.inbox.clear()]);
			platform.clearAccountPreferences();
			clearDocumentPreferences(platform.preferences, tenantIds);
			platform.preferences.remove(mailAlertKey);
		});
		this.db.on((table) => (this.versions[table] += 1));
		this.db.onPending((pending) => (this.network.pending = pending));
	}

	t(key: string, params?: TranslationParams) {
		return this.i18n.t(key, params);
	}

	message(error: unknown): string {
		return error instanceof ApiError ? error.message : this.t('error.internal');
	}

	fieldErrors(error: unknown): { [field: string]: string } {
		return error instanceof ApiError ? error.fields : {};
	}

	/** Runs a change and reports the outcome as a toast, with an undo action where one is given. */
	async run<T>(action: () => Promise<T>, options: RunOptions = {}): Promise<T | null> {
		try {
			const result = await action();
			if (options.success) {
				const undo = options.undo;
				toast.success(this.t(options.success, options.successParams), {
					action: undo
						? { label: this.t('ui.ws.undo'), onClick: () => void this.run(undo, { success: 'ui.ws.undone' }) }
						: undefined,
				});
			}
			return result;
		} catch (error) {
			if (options.onError) options.onError(this.message(error));
			else toast.error(this.message(error));
			return null;
		}
	}

	/**
	 * Saves an in-place edit of one record: a quiet toast with undo, which restores the previous values on the
	 * latest revision so later edits by others are not lost.
	 */
	async patch<Record extends { id: string; revision: number }, Patch extends object>(
		api: Patchable<Record, Patch>,
		record: Record,
		patch: Patch,
		label: string,
	): Promise<Record | null> {
		const previous = Object.fromEntries(Object.keys(patch).map((key) => [key, record[key as keyof Record]])) as Patch;
		return this.run(() => api.update(record.id, record.revision, patch), {
			success: 'ui.ws.inline.saved',
			successParams: { field: label },
			undo: async () => {
				const current = await api.get(record.id);
				return api.update(record.id, current.revision, previous);
			},
		});
	}

	/** Registers the page's create action for the "N" shortcut; returns the cleanup. */
	registerNewAction(action: () => void): () => void {
		this.newAction = action;
		return () => {
			if (this.newAction === action) this.newAction = null;
		};
	}

	/** Registers the page's keys for the app's key handler and the «?» overview; returns the cleanup. */
	registerPageKeys(keys: PageKeys): () => void {
		this.pageKeys = keys;
		return () => {
			if (this.pageKeys === keys) this.pageKeys = null;
		};
	}

	resetDemo() {
		this.db.reset();
		void this.session.refresh();
	}
}

export const [useWorkspace, setWorkspace] = createContext<Workspace>();
