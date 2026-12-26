import { demoVacations } from './vacations.ts';
import { demoOrderNotices } from './order-notices.ts';
import { demoCapacity } from './spitex-capacity.ts';
import { mockDatabase } from '../data/database.ts';
import { eligibleDemoAgreement } from './contracts/booking-templates.ts';
import { WorkspaceApi } from '../data/workspace-api.ts';
import type { Backend, BackendCore } from '../backend/types.ts';
import { AccountApi } from './account-api.ts';
import { MockAuthGateway } from './auth.ts';
import { demoBookingAdmin } from './booking-admin.ts';
import { DemoBookingStore } from './booking-state.ts';
import { demoRecords } from './contracts/records.ts';
import { ContractDemoStore, signatureRepo } from './contracts/store.ts';
import { demoTemplates } from './contracts/templates.ts';
import { projectDemoCatalog } from './media-catalog.ts';
import { demoMediaEditorial } from './media-editorial.ts';
import { demoMediaOffers } from './media-offers.ts';
import { mockPlanDesk } from './media-plans.ts';
import { demoMediaSettings } from './media-settings.ts';
import { createSeed, demoPassword, demoRowsFor } from './seed.ts';
import { demoVisitReserve } from './spitex-reserve.ts';
import { demoErrorLog } from './error-log.ts';
import { demoRecordAccess } from './record-access.ts';
import { DemoWorkspaceTables } from './workspace-tables.ts';
import { demoUnsubscribeToken } from './newsletter.ts';

/** The app without a server: everything in the browser's storage, with the server's rules played along. */
export function createDemoBackend(core: BackendCore): Backend {
	const { localize, context, storage, platform } = core;
	const db = mockDatabase({
		storage,
		localize,
		seed: () => createSeed(new Date()),
		conditions: () => core.network.conditions(),
	});
	const bookings = new DemoBookingStore(storage);
	const store = new ContractDemoStore(db, context, storage);
	const tables = new DemoWorkspaceTables(db, context, store, bookings);
	const api = new WorkspaceApi(tables, context);
	const account = new AccountApi(db, core.caller, { password: demoPassword, starterRows: demoRowsFor });
	const templates = () =>
		Promise.resolve(
			store
				.read()
				.templates.filter((t) => t.tenantId === context.tenantId() && eligibleDemoAgreement(t))
				.map(({ id, title }) => ({ id, title })),
		);
	const project = () => projectDemoCatalog(db, platform.preferences);
	project();
	db.on((table) => {
		if (table === 'mediaEditorial' || table === 'mediaSettings' || table === 'mediaOffers' || table === 'tenants')
			project();
	});
	return {
		db,
		remote: null,
		sync: null,
		account,
		auth: new MockAuthGateway(account, localize),
		api,
		contracts: {
			contractsRepo: demoRecords(store),
			contractTemplatesRepo: demoTemplates(store),
			userSignatureRepo: signatureRepo(store),
		},
		mediaOffers: demoMediaOffers(db, context),
		mediaEditorial: demoMediaEditorial(db, context),
		mediaAssignments: mockPlanDesk(db, context),
		mediaSettings: demoMediaSettings(db, context),
		orderNotices: demoOrderNotices(db, context),
		vacations: demoVacations(db, context, bookings),
		capacity: demoCapacity(db, context, bookings),
		visitReserves: demoVisitReserve(db, context),
		booking: demoBookingAdmin(db, context, bookings, templates),
		mailSettings: tables.mailSettings,
		mailOutgoing: tables.mailOutgoing,
		documentShares: tables.documentShares,
		newsletterForms: tables.newsletterForms,
		newsletterConsents: tables.newsletterConsents,
		campaignWorkflow: tables.campaignWorkflow,
		bankImports: tables.bankImports,
		invoiceSends: tables.invoiceSends,
		invoicePdfUrl: async (invoice) => (await api.documents.get(invoice.documentId)).dataUrl,
		partyMerge: (keepId, mergeId) => tables.mergeParties(keepId, mergeId),
		recordAccess: demoRecordAccess(db, context),
		errorLog: demoErrorLog(core.platform.updater.version),
		demo: { password: demoPassword, unsubscribeToken: demoUnsubscribeToken },
	};
}
