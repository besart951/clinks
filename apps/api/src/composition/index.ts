import { financeServices } from './finance.ts';
import { mailServices } from './mail.ts';
import { DocumentShares } from '../services/documents/shares.ts';
import type { Services } from '../services/context.ts';
import { FileService } from '../services/documents/files.ts';
import { SyncService } from '../services/sync/service.ts';
import { PlanWrites } from '../services/spitex/plan-writes.ts';
import { rowEffects } from '../services/sync/effects.ts';
import { RowWriter } from '../services/sync/writer.ts';
import { operationWriter } from '../services/sync/operation.ts';
import { printInvoice } from '../adapters/finance/invoice-pdf.ts';
import { InvoiceArchive } from '../services/finance/invoice-archive.ts';
import { PartyService } from '../services/parties/merge.ts';
import { RecordAccess } from '../services/parties/record-access.ts';
import { ClientErrors } from '../services/client-errors.ts';
import { PlatformTenants } from '../services/tenancy/platform.ts';
import type { Context } from 'hono';
import { type OpenedSession, sessionService } from '../services/auth/sessions.ts';
import { callerOf, claimsOf, deliverSession } from '../http/session.ts';
import { planningServices } from './planning.ts';
import { mediaServices } from './media.ts';
import { contractServices } from './contract.ts';
import { bookingServices } from './booking.ts';
import { accountServices } from './accounts.ts';
import type { Config } from '../config.ts';

export function createDependencies(services: Services, config: Pick<Config, 'TRUST_PROXY' | 'COOKIE_SECURE'>) {
	const archive = new InvoiceArchive(services, printInvoice);
	const sessions = sessionService(services);
	const accounts = accountServices(services, sessions);
	return {
		...accounts,
		...financeServices(services, archive),
		...mailServices(services),
		...bookingServices(services),
		...contractServices(services),
		...mediaServices(services),
		...planningServices(services),
		ready: async () => {
			await services.db.selectFrom('users').select('id').limit(1).execute();
		},
		publicKeys: () => services.tokens.jwks(),
		webOrigin: () => services.config.WEB_ORIGIN,
		files: new FileService(services),
		documentShares: new DocumentShares(services),
		parties: new PartyService(services),
		recordAccess: new RecordAccess(services),
		clientErrors: new ClientErrors(services),
		platformTenants: new PlatformTenants(services),
		sync: new SyncService(
			services,
			(scope, role) => new PlanWrites(services, scope, role),
			operationWriter(new RowWriter(services.now, rowEffects(services, archive)), services.now),
		),
		caller: (c: Context) => callerOf(c, config.TRUST_PROXY),
		deliver: (c: Context, opened: OpenedSession) => deliverSession(c, opened, config.COOKIE_SECURE),
		claims: (c: Context) => claimsOf(c, services, sessions),
	};
}

type Dependencies = ReturnType<typeof createDependencies>;

/** A router receives only its declared use cases. Service implementations and their private fields stay replaceable. */
export type RouteDeps<K extends keyof Dependencies> = {
	readonly [P in K]: Dependencies[P] extends (...args: never[]) => unknown
		? Dependencies[P]
		: Pick<Dependencies[P], keyof Dependencies[P]>;
};
