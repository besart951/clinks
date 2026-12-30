import { moduleBooked, roleGrants } from '@clinks/domain/permissions';
import { createContext } from 'svelte';
import { toast } from 'svelte-sonner';
import type { BackendFactory } from './backend/types.ts';
import { loadBackend } from './composition/workspace.ts';
import { roleFor } from './data/account.ts';
import { tableNames, type TableName } from './data/database.ts';
import { DocumentFiles } from './data/documents/files.ts';
import { OfflineDocuments } from './data/documents/offline.ts';
import { InvoiceDelivery } from './data/finance/invoice-delivery.ts';
import { InvoiceFiles } from './data/finance/invoice-files.ts';
import { NetworkSimulator } from './data/network.svelte.ts';
import type { RequestContext } from './data/repository.ts';
import { clearDocumentPreferences } from './features/documents/preferences.ts';
import { mailAlertKey } from './features/mail/mail-alert-key.ts';
import { Translator } from './i18n/translator.svelte.ts';
import type { Platform } from './platform/types.ts';
import { browserStorage } from './platform/web-storage.ts';
import { createWebPlatform } from './platform/web.svelte.ts';
import { Session } from './session/session.svelte.ts';
import { ThemeController } from './state/theme.svelte.ts';
import { workspaceActions } from './state/actions.ts';
import { PageShortcuts } from './state/page-shortcuts.svelte.ts';
export type { RunOptions } from './state/actions.ts';
export type { Workspace } from './workspace-context.ts';
import type { Workspace } from './workspace-context.ts';

export async function createWorkspace(platform: Platform = createWebPlatform()): Promise<Workspace> {
	return assembleWorkspace(await loadBackend(), platform);
}

function assembleWorkspace(createBackend: BackendFactory, platform: Platform): Workspace {
	// In a self-contained demo the database stays reachable even without a network interface.
	const localDemo = import.meta.env.STANDALONE && !import.meta.env.VITE_API_URL;
	const network = new NetworkSimulator(platform.preferences, localDemo ? 'local' : 'browser');
	const i18n = new Translator(platform.preferences);
	const theme = new ThemeController(platform.preferences);
	const storage = browserStorage();
	const persistent = storage !== null;
	const localize = (key: string) => i18n.t(key);
	const caller = { userId: () => session.callerId(), tenantId: () => session.tenantId, localize };
	const context: RequestContext = {
		tenantId: () => session.tenantId,
		actorId: () => session.callerId(),
		scopeVersion: () => session.scopeVersion,
		can: (permission) => roleGrants(roleFor(db, session.callerId(), session.tenantId), permission),
		booked: (module) => {
			const tenant = db.table('tenants').find((row) => row.id === session.tenantId);
			return tenant ? moduleBooked(tenant, module) : false;
		},
		localize,
	};
	const { db, contracts, documents, invoiceSends, invoicePdfUrl, ...services } = createBackend({
		rejected: (message) => toast.error(message),
		platform,
		storage,
		network,
		locale: () => i18n.locale,
		localize,
		caller,
		refreshSession: (reload) => {
			if (session.status !== 'authenticated') return;
			void actions.run(async () => {
				await reload();
				await session.refresh();
			});
		},
		context,
	});

	const versions = $state(Object.fromEntries(tableNames.map((name) => [name, 0])) as Record<TableName, number>);
	const offline = new OfflineDocuments(platform.offline);
	const session = new Session(services.account, services.auth, platform.secure, async (tenantIds) => {
		await Promise.all([offline.clear(), platform.inbox.clear()]);
		platform.clearAccountPreferences();
		clearDocumentPreferences(platform.preferences, tenantIds);
		platform.preferences.remove(mailAlertKey);
	});
	const actions = workspaceActions(
		(key, params) => i18n.t(key, params),
		toast,
		() => session.scopeVersion,
	);
	const fileSource = { session, t: localize };
	db.on((table) => (versions[table] += 1));
	db.onPending((pending) => (network.pending = pending));
	return {
		...services,
		...contracts,
		...actions,
		notify: toast,
		platform,
		network,
		i18n,
		theme,
		persistent,
		session,
		versions,
		changes: { on: (listener) => db.on(listener) },
		shortcuts: new PageShortcuts(),
		documentFiles: new DocumentFiles(documents, platform.files, offline, fileSource),
		invoiceFiles: new InvoiceFiles(invoicePdfUrl, platform.files, fileSource),
		invoiceDelivery: new InvoiceDelivery(invoiceSends, localize),
		resetDemo() {
			db.reset();
			void session.refresh();
		},
	};
}
export const [useWorkspace, setWorkspace] = createContext<Workspace>();
