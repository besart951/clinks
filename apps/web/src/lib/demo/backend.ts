import { demoRecordStore } from './record-store.ts';
import { demoDocuments } from './documents/storage.ts';
import { demoVacations } from './time/vacations.ts';
import { demoOrderNotices } from './spitex/order-notices.ts';
import { demoCapacity } from './spitex/capacity.ts';
import { mockDatabase } from './database.ts';
import { eligibleDemoAgreement } from './contracts/booking-templates.ts';
import type { Backend, BackendCore } from '../backend/types.ts';
import { demoAccount } from './account/operations.ts';
import { MockAuthGateway } from './account/auth-gateway.ts';
import { demoBookingAdmin } from './booking/admin.ts';
import { DemoBookingStore } from './booking/state.ts';
import { demoRecords } from './contracts/records.ts';
import { ContractDemoStore, signatureRepo, type ContractFiles } from './contracts/store.ts';
import { demoTemplates } from './contracts/templates.ts';
import { projectDemoCatalog } from './media/catalog-projection.ts';
import { demoMediaEditorial } from './media/editorial.ts';
import { demoMediaOffers } from './media/offers.ts';
import { mockPlanDesk } from './media/plans.ts';
import { demoMediaSettings } from './media/settings.ts';
import { createSeed, demoPassword, demoRowsFor } from './seed.ts';
import { demoVisitReserve } from './spitex/reserve.ts';
import { demoErrorLog } from './error-log.ts';
import { demoRecordAccess } from './record-access.ts';
import { demoRepositories } from './repositories.ts';
import { demoUnsubscribeToken } from './newsletter/unsubscribe.ts';

/** The app without a server: everything in the browser's storage, with the server's rules played along. */
export function createDemoBackend(core: BackendCore, files: ContractFiles): Backend {
	const { localize, context, storage } = core;
	const db = mockDatabase({
		context,
		storage,
		localize,
		seed: () => createSeed(new Date()),
		conditions: () => core.network.conditions(),
	});
	const bookings = new DemoBookingStore(storage);
	const records = demoRecordStore(storage, localize);
	const plans = { records, now: Date.now };
	const mediaEditorial = demoMediaEditorial(db, context, plans);
	const store = new ContractDemoStore(db, context, { storage, files });
	const services = demoRepositories(db, context, store, bookings);

	const account = demoAccount(db, core.caller, { password: demoPassword, starterRows: demoRowsFor });

	const templates = (tenant: string) =>
		store
			.read()
			.templates.filter((t) => t.tenantId === tenant && eligibleDemoAgreement(t))
			.map(({ id, title }) => ({ id, title }));
	const project = () => projectDemoCatalog(db, records);
	project();
	db.on((table) => {
		if (table === 'mediaEditorial' || table === 'mediaSettings' || table === 'mediaOffers' || table === 'tenants')
			project();
	});
	return {
		db,
		serverSession: null,
		collaborationToken: null,
		mediaUploads: null,
		documents: demoDocuments(context),
		sync: null,
		account,
		phones: null,
		teamMessages: null,
		auth: new MockAuthGateway(account, localize),
		...services,
		contracts: {
			contractsRepo: demoRecords(store),
			contractTemplatesRepo: demoTemplates(
				store,
				(tenantId) => bookings.read(tenantId)?.settings.cancellationCutoffHours,
			),
			userSignatureRepo: signatureRepo(store),
		},
		mediaOffers: demoMediaOffers(db, context),
		mediaEditorial,
		mediaAssignments: mockPlanDesk(db, context, plans),
		mediaSettings: demoMediaSettings(db, context, mediaEditorial),
		orderNotices: demoOrderNotices(db, context),
		vacations: demoVacations(db, context, bookings),
		capacity: demoCapacity(db, context, bookings),
		visitReserves: demoVisitReserve(db, context),
		booking: demoBookingAdmin(db, context, bookings, templates),
		recordAccess: demoRecordAccess(db, context),
		errorLog: demoErrorLog(core.platform.updater.version),
		demo: { password: demoPassword, unsubscribeToken: demoUnsubscribeToken },
	};
}
