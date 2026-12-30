import type { DocumentFiles } from './data/documents/files.ts';
import type { InvoiceDelivery } from './data/finance/invoice-delivery.ts';
import type { InvoiceFiles } from './data/finance/invoice-files.ts';
import type { NetworkSimulator } from './data/network.svelte.ts';
import type { TableName } from './data/snapshot.ts';
import type { Translator } from './i18n/translator.svelte.ts';
import type { Platform } from './platform/types.ts';
import type { Session } from './session/session.svelte.ts';
import type { ThemeController } from './state/theme.svelte.ts';
import type { WorkspaceServices } from './backend/types.ts';
import type { ContractRepos } from './data/contracts/repositories.ts';
import type { TableChanges } from './data/table-changes.ts';
import type { Feedback, WorkspaceActions } from './state/actions.ts';
import type { PageShortcuts } from './state/page-shortcuts.svelte.ts';
/** The root view binds services once. Each feature declares the subset it consumes. */
export interface Workspace extends Readonly<WorkspaceServices>, Readonly<ContractRepos>, WorkspaceActions {
	readonly notify: Feedback;
	readonly platform: Platform;
	readonly network: NetworkSimulator;
	readonly i18n: Translator;
	readonly theme: ThemeController;
	readonly changes: TableChanges;
	readonly documentFiles: DocumentFiles;
	readonly invoiceFiles: InvoiceFiles;
	readonly invoiceDelivery: InvoiceDelivery;
	readonly session: Session;
	readonly persistent: boolean;
	readonly shortcuts: PageShortcuts;
	readonly versions: Readonly<Record<TableName, number>>;
	resetDemo(): void;
}
