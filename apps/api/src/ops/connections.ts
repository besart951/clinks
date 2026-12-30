import { billingGroup, checkBilling } from './billing.ts';
import { databaseGroup, checkDatabase, checkReplication } from './database.ts';
import { checkStorage, storageGroup } from './storage.ts';
import { checkMail, mailGroup } from './mail.ts';
import { endpointGroup, checkEndpoints } from './endpoints.ts';
import type { EnvFiles } from './env.ts';
import { runProbes } from './probes.ts';
import type { Check } from './result.ts';

/** Talks to the database, bucket, mail server, Stripe and — once deployed — the public endpoints. */
export async function connectionChecks({ api, powersync }: EnvFiles, { readOnly = false } = {}): Promise<Check[]> {
	return runProbes([
		{ group: databaseGroup, run: (checks) => checkDatabase(checks, api.DATABASE_URL) },
		{ group: databaseGroup, run: (checks) => checkReplication(checks, powersync.PS_DATA_SOURCE_URI) },
		{ group: storageGroup, run: (checks) => checkStorage(checks, api, readOnly) },
		{ group: mailGroup, run: (checks) => checkMail(checks, api) },
		{ group: billingGroup, run: (checks) => checkBilling(checks, api) },
		{ group: endpointGroup, run: (checks) => checkEndpoints(checks, api) },
	]);
}
