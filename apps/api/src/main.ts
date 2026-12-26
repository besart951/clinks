import { startReportTasks } from './services/report-tasks.ts';
import { startPush } from './services/push.ts';
import Stripe from 'stripe';
import { startWeeklyPlans } from './services/weekly-treatments.ts';
import { startOrderReviews } from './services/order-notices.ts';
import { loadMediaPayments } from './services/media/stripe-sandbox.ts';
import { processMediaPayments } from './services/media/payment-reconcile.ts';
import { loadMediaStore } from './media-config.ts';
import { priceBook } from './services/billing.ts';
import { ObjectStore } from './object-store.ts';
import { SecretBox } from './crypto.ts';
import { createDb } from '@clinks/db/client';
import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { smtpMailer } from './mailer.ts';
import { PostgresRateLimiter, pruneRateLimits } from './services/rate-limits.ts';
import { pruneClientErrors } from './services/client-errors.ts';
import type { Services } from './services/context.ts';
import { MailWorker } from './services/mail-worker.ts';
import { InboundMail } from './services/inbound.ts';
import { CampaignDispatcher } from './services/campaigns.ts';
import { expireSignUps } from './services/newsletter-signup.ts';
import { AppointmentReminders } from './services/appointment-mail.ts';
import { pruneMailOutbox } from './services/mail-retention.ts';
import { DocumentText } from './services/document-text.ts';
import { imapSource, mailpitSource } from './inbound-sources.ts';
import { pruneExpiredTokens } from './services/sessions.ts';
import { TokenService } from './tokens.ts';

const config = loadConfig();
const billing = config.STRIPE_SECRET_KEY
	? {
			stripe: new Stripe(config.STRIPE_SECRET_KEY, { timeout: 10000 }),
			secret: config.STRIPE_WEBHOOK_SECRET ?? '',
			prices: priceBook.parse(JSON.parse(config.STRIPE_PRICES ?? '{}')),
			tax: config.STRIPE_TAX,
		}
	: undefined;
if (billing && !billing.secret) throw new Error('STRIPE_WEBHOOK_SECRET is required when billing is enabled');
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

const services: Services = {
	mediaPayments: loadMediaPayments(process.env),
	...loadMediaStore(process.env),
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
	config,
	now: () => new Date(),
};
const app = createApp({ services, config });
const pushTimer = startPush(services);
const reportTimer = config.REPORT_TASK_WORKER ? startReportTasks(services) : undefined;
const mailWorker = new MailWorker(services, { ratePerSecond: config.MAIL_RATE_PER_SECOND });
if (config.MAIL_WORKER) mailWorker.start();
const inboundSource = config.INBOUND_IMAP_URL
	? imapSource(config.INBOUND_IMAP_URL)
	: config.INBOUND_MAILPIT_URL
		? mailpitSource(config.INBOUND_MAILPIT_URL, config.INBOUND_DOMAIN)
		: null;
const inbound =
	inboundSource && config.MAIL_WORKER && config.INBOUND_DOMAIN
		? new InboundMail(services, inboundSource, config.INBOUND_DOMAIN)
		: null;
let inboundRunning = false;
const inboundTimer = inbound
	? setInterval(() => {
			if (inboundRunning) return;
			inboundRunning = true;
			void inbound
				.poll()
				.catch((error: unknown) =>
					console.error(JSON.stringify({ event: 'mail.inbound_failed', errorType: (error as Error)?.name ?? 'Error' })),
				)
				.finally(() => {
					inboundRunning = false;
				});
		}, 30_000)
	: undefined;
inboundTimer?.unref();
const campaigns = new CampaignDispatcher(services);
const reminders = new AppointmentReminders(services);
const documentText = new DocumentText(services);
let scheduleRunning = false;
const scheduleTimer = config.MAIL_WORKER
	? setInterval(() => {
			if (scheduleRunning) return;
			scheduleRunning = true;
			const jobs = [
				['media_payments', () => processMediaPayments(services)],
				['campaigns', () => campaigns.dispatch()],
				['reminders', () => reminders.dispatch()],
				['document_text', () => documentText.run()],
			] as const;
			void Promise.allSettled(jobs.map(([, run]) => run()))
				.then((results) => {
					for (const [index, result] of results.entries()) {
						if (result.status === 'rejected')
							console.error(
								JSON.stringify({
									event: 'mail.schedule_failed',
									job: jobs[index][0],
									errorType: (result.reason as Error)?.name ?? 'Error',
								}),
							);
					}
				})
				.finally(() => {
					scheduleRunning = false;
				});
		}, 30_000)
	: undefined;
scheduleTimer?.unref();

const server = serve({ fetch: app.fetch, port: config.PORT }, (info) =>
	console.log(`CLinks API on http://localhost:${info.port}`),
);

const weeklyPlans = startWeeklyPlans(services);
const orderReviews = startOrderReviews(services);
const pruneTimer = setInterval(() => {
	// Unconfirmed sign-ups first: deleting them by their expired link needs the link still there.
	void expireSignUps(db, new Date())
		.then(() => pruneExpiredTokens(db, new Date()))
		.then(() => pruneRateLimits(db, new Date()))
		.then(() => pruneClientErrors(db, new Date()))
		.then(() => pruneMailOutbox(db, new Date()))
		.catch((error: unknown) =>
			console.error(
				JSON.stringify({ event: 'auth.prune_failed', message: error instanceof Error ? error.message : String(error) }),
			),
		);
}, 60 * 60_000);
pruneTimer.unref();

let closing = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
	process.on(signal, () => {
		if (closing) return;
		closing = true;
		clearInterval(pruneTimer);
		clearInterval(weeklyPlans);
		clearInterval(orderReviews);
		clearInterval(pushTimer);
		clearInterval(reportTimer);
		mailWorker.stop();
		clearInterval(inboundTimer);
		clearInterval(scheduleTimer);
		const timeout = setTimeout(() => {
			void Promise.all([db.destroy(), limits.destroy()]).finally(() => process.exit(0));
		}, 10_000);
		timeout.unref();
		server.close(() => {
			clearTimeout(timeout);
			void db.destroy();
			void limits.destroy();
		});
	});
}
