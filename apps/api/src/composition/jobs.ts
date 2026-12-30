import { imapSource } from '../adapters/mail/imap.ts';
import { mailpitSource } from '../adapters/mail/mailpit.ts';
import { AppointmentReminders } from '../services/appointments/reminders.ts';
import { pruneExpiredTokens } from '../services/auth/token-retention.ts';
import { pruneClientErrors } from '../services/client-errors.ts';
import type { Services } from '../services/context.ts';
import { outboxQueue } from '../services/delivery/queue.ts';
import { MailWorker } from '../services/delivery/worker.ts';
import { DocumentText } from '../services/documents/search-text.ts';
import { pruneMailOutbox } from '../services/mail/retention.ts';
import { processMediaPayments } from '../services/media/payment-reconcile.ts';
import { sendPushBatch } from '../services/messaging/push-delivery.ts';
import { CampaignDispatcher } from '../services/newsletter/campaign-dispatcher.ts';
import { expireSignUps } from '../services/newsletter/expiry.ts';
import { pruneRateLimits } from '../services/rate-limits.ts';
import { checkOrderNotices } from '../services/spitex/order-notices.ts';
import { processReportTasks } from '../services/spitex/report-tasks.ts';
import { checkWeeklyPlans } from '../services/spitex/weekly-treatments.ts';
import { incomingMail } from './inbound.ts';
import { firebase } from '../adapters/push/firebase.ts';
import type { Config } from '../config.ts';
import type { PeriodicJob } from '../runtime/periodic.ts';

type JobConfig = Pick<
	Config,
	| 'INBOUND_IMAP_URL'
	| 'INBOUND_MAILPIT_URL'
	| 'INBOUND_DOMAIN'
	| 'MAIL_WORKER'
	| 'MAIL_RATE_PER_SECOND'
	| 'REPORT_TASK_WORKER'
	| 'FCM_SERVICE_ACCOUNT'
>;

export function backgroundJobs(services: Services, config: JobConfig): PeriodicJob[] {
	const jobs: PeriodicJob[] = [
		{
			everyMs: 60_000,
			immediate: true,
			failure: { event: 'spitex.weekly_plan_failed' },
			run: () => checkWeeklyPlans(services),
		},
		{
			everyMs: 60_000,
			immediate: true,
			failure: { event: 'spitex.order_review_failed' },
			run: () => checkOrderNotices(services.db, services.now()),
		},
		{ everyMs: 3_600_000, failure: { event: 'auth.prune_failed' }, run: () => prune(services.db, services.now()) },
	];
	if (config.REPORT_TASK_WORKER)
		jobs.push({ everyMs: 60_000, failure: { event: 'report_tasks.failed' }, run: () => processReportTasks(services) });
	if (config.FCM_SERVICE_ACCOUNT) {
		const deliver = firebase(config.FCM_SERVICE_ACCOUNT);
		jobs.push({ everyMs: 3000, failure: { event: 'push.failed' }, run: () => sendPushBatch(services, deliver) });
	}
	if (config.MAIL_WORKER) jobs.push(...mailJobs(services, config));
	return jobs;
}

function mailJobs(services: Services, config: JobConfig): PeriodicJob[] {
	const mailWorker = new MailWorker(outboxQueue(services), { ratePerSecond: config.MAIL_RATE_PER_SECOND });
	const inboundSource = config.INBOUND_IMAP_URL
		? imapSource(config.INBOUND_IMAP_URL)
		: config.INBOUND_MAILPIT_URL
			? mailpitSource(config.INBOUND_MAILPIT_URL, config.INBOUND_DOMAIN)
			: null;
	const campaigns = new CampaignDispatcher(services);
	const reminders = new AppointmentReminders(services);
	const documentText = new DocumentText(services);

	const jobs: PeriodicJob[] = [
		{ everyMs: 2000, failure: { event: 'mail.worker_failed' }, run: () => mailWorker.runOnce() },
	];
	if (inboundSource && config.INBOUND_DOMAIN) {
		const inbound = incomingMail(services, inboundSource, config.INBOUND_DOMAIN);
		jobs.push({ everyMs: 30_000, failure: { event: 'mail.inbound_failed' }, run: () => inbound.poll() });
	}
	const scheduled = [
		['media_payments', () => processMediaPayments(services)],
		['campaigns', () => campaigns.dispatch()],
		['reminders', () => reminders.dispatch()],
		['document_text', () => documentText.run()],
	] as const;
	for (const [job, run] of scheduled)
		jobs.push({ everyMs: 30_000, failure: { event: 'mail.schedule_failed', job }, run });
	return jobs;
}

async function prune(db: Services['db'], cutoff: Date) {
	// Use one cutoff. Each unconfirmed request needs its expired link for tenant discovery.
	await expireSignUps(db, cutoff);
	await pruneExpiredTokens(db, cutoff);
	await pruneRateLimits(db, cutoff);
	await pruneClientErrors(db, cutoff);
	await pruneMailOutbox(db, cutoff);
}
