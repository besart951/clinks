import { createDb } from '@clinks/db/client';
import { serve } from '@hono/node-server';
import Stripe from 'stripe';
import { ObjectStore } from './adapters/documents/s3.ts';
import { withDocumentStores } from './adapters/documents/tenant-stores.ts';
import { smtpMailer } from './adapters/mail/smtp.ts';
import { postgresMedia } from './adapters/media/postgres.ts';
import { loadMediaPayments } from './adapters/payments/media-stripe.ts';
import { stripeSubscriptions } from './adapters/payments/stripe-subscriptions.ts';
import { createApp } from './app.ts';
import { billingConfig } from './billing-config.ts';
import { loadConfig } from './config.ts';
import { SecretBox } from './crypto.ts';
import { loadMediaStore } from './media-config.ts';
import type { Services } from './services/context.ts';
import { PostgresRateLimiter } from './services/rate-limits.ts';
import { TokenService } from './tokens.ts';
import { resolveTxt } from 'node:dns/promises';
import { backgroundJobs } from './composition/jobs.ts';
import { startJobs } from './runtime/periodic.ts';
import { shutdownOnce } from './runtime/shutdown.ts';

const config = loadConfig();
const settings = billingConfig(config);
if (settings.kind === 'invalid') throw new Error(settings.hint);
const billing =
	settings.kind === 'enabled'
		? stripeSubscriptions({
				stripe: new Stripe(settings.key, { timeout: 10000 }),
				secret: settings.secret,
				prices: settings.prices,
				tax: config.STRIPE_TAX,
			})
		: undefined;
const db = createDb(config.DATABASE_URL);
// Rate limits are counted while a request may hold a transaction on `db`: their own connections, so a full pool of
// such requests cannot wait on itself.
const limits = createDb(config.DATABASE_URL, { max: 2 });
const tokens = await TokenService.create({
	issuer: config.TOKEN_ISSUER,
	audience: config.TOKEN_AUDIENCE,
	signingKey: config.SIGNING_KEY,
	previousPublicKeys: config.PREVIOUS_PUBLIC_KEYS,
});
if (!config.SIGNING_KEY) console.warn('No SIGNING_KEY: using a key that lasts until restart (development only).');

const media = loadMediaStore(process.env);
const services: Services = withDocumentStores({
	mediaPayments: loadMediaPayments(process.env),
	...media,
	mediaPostgres: media.mediaPostgres ? postgresMedia : undefined,
	billing,
	db,
	objects: config.S3_BUCKET
		? new ObjectStore({ bucket: config.S3_BUCKET, endpoint: config.S3_ENDPOINT, region: config.S3_REGION })
		: undefined,
	secrets: config.STORAGE_SECRET_KEY ? SecretBox.fromBase64(config.STORAGE_SECRET_KEY) : SecretBox.ephemeral(),
	tokens,
	mailer: smtpMailer(config.SMTP_URL, config.MAIL_FROM),
	relay: config.SMTP_RELAY_URL ? smtpMailer(config.SMTP_RELAY_URL, config.MAIL_FROM) : undefined,
	limiter: new PostgresRateLimiter(limits),
	resolveTxt,
	config,
	now: () => new Date(),
});
const app = createApp({ services, config });

const stopJobs = startJobs(backgroundJobs(services, config));
const server = serve({ fetch: app.fetch, port: config.PORT }, (info) =>
	console.log(`CLinks API on http://localhost:${info.port}`),
);

const close = shutdownOnce(
	() => new Promise<void>((resolve) => server.close(() => resolve())),
	stopJobs,
	async () => {
		await Promise.all([db.destroy(), limits.destroy()]);
	},
);
const shutdown = () => {
	const timeout = setTimeout(() => process.exit(0), 10_000);
	timeout.unref();
	void close()
		.catch((error: unknown) => {
			console.error(
				JSON.stringify({ event: 'api.shutdown_failed', errorType: error instanceof Error ? error.name : 'Error' }),
			);
			process.exitCode = 1;
		})
		.finally(() => clearTimeout(timeout));
};
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, shutdown);
