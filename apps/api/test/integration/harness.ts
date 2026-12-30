import { createDb, type Db } from '@clinks/db/client';
import { createTestDatabase, type TestDatabase } from '@clinks/db/testing';
import { decodeBase32IgnorePadding } from '@oslojs/encoding';
import { generateHOTP } from '@oslojs/otp';
import { withDocumentStores } from '../../src/adapters/documents/tenant-stores.ts';
import { postgresMedia } from '../../src/adapters/media/postgres.ts';
import { createApp } from '../../src/app.ts';
import { SecretBox } from '../../src/crypto.ts';
import { AppointmentReminders } from '../../src/services/appointments/reminders.ts';
import { incomingMail } from '../../src/composition/inbound.ts';
import { outboxQueue } from '../../src/services/delivery/queue.ts';
import { MailWorker } from '../../src/services/delivery/worker.ts';
import { DocumentText } from '../../src/services/documents/search-text.ts';
import { CampaignDispatcher } from '../../src/services/newsletter/campaign-dispatcher.ts';
import type { Billing } from '../../src/services/ports/billing.ts';
import type { DocumentStore } from '../../src/services/ports/document-stores.ts';
import type { MediaPaymentGateway } from '../../src/services/ports/media-payments.ts';
import { PostgresRateLimiter } from '../../src/services/rate-limits.ts';
import { TokenService } from '../../src/tokens.ts';
import { MemoryInbound, MemoryMailer } from '../support/mail.ts';

export const password = 'correct-horse-battery';

/** The API on a fresh database, with mails kept in memory and a clock tests can move. */
export async function startApi(
	billing?: Billing,
	options: {
		allowInternalStorage?: boolean;
		mediaPayments?: MediaPaymentGateway;
		objects?: DocumentStore;
		mediaPostgres?: boolean;
		mediaStorage?: import('../../src/services/ports/media-files.ts').MediaBucket;
		mediaQuotaBytes?: number;
		webOrigin?: string;
	} = {},
) {
	const database: TestDatabase = await createTestDatabase();
	const db: Db = createDb(database.appUrl, { max: 4 });
	const owner: Db = createDb(database.ownerUrl, { max: 2 });
	// As in production: the limits count in Postgres, on connections of their own.
	const limits: Db = createDb(database.appUrl, { max: 2 });
	const tokens = await TokenService.create({ issuer: 'http://test', audience: 'clinks' });
	const mailer = new MemoryMailer();
	// Mail from workspaces' own domains, and the DNS their records are looked up in.
	const relay = new MemoryMailer();
	const dns = new Map<string, string[]>();
	const clock = { offset: 0 };
	const media = {
		db,
		mediaStorage: options.mediaStorage,
		mediaPostgres: options.mediaPostgres ? postgresMedia : undefined,
	};
	const services = withDocumentStores({
		objects: options.objects,
		mediaPayments: options.mediaPayments,
		...media,
		mediaQuotaBytes: options.mediaQuotaBytes,
		billing,
		tokens,
		mailer,
		relay,
		resolveTxt: async (host: string) => {
			const texts = dns.get(host);
			if (!texts) throw Object.assign(new Error('not found'), { code: 'ENOTFOUND' });
			return texts.map((text) => [text]);
		},
		limiter: new PostgresRateLimiter(limits),
		secrets: SecretBox.ephemeral(),
		// Fixed DNS: provider hosts resolve to a public address, one name points inside.
		resolveHost: async (host: string) => (host === 'internal.example.com' ? ['10.1.2.3'] : ['185.10.20.30']),
		config: {
			WEB_ORIGIN: options.webOrigin ?? 'http://web.test',
			AUTH_REGULAR_LOGIN_MFA_PAUSED: false,
			API_ORIGIN: 'http://api.test',
			STORAGE_ALLOW_INTERNAL: options.allowInternalStorage ?? false,
			INBOUND_DOMAIN: 'in.clinks.test',
		},
		now: () => new Date(Date.now() + clock.offset),
	});
	const app = createApp({
		services,
		config: { WEB_ORIGIN: options.webOrigin ?? 'http://web.test', COOKIE_SECURE: true, TRUST_PROXY: true },
	});
	// The outbox is sent after every request, so tests see the mails a call caused right after it.
	const mailWorker = new MailWorker(outboxQueue(services), { ratePerSecond: 10_000 });
	// Due campaigns are expanded into the outbox after every request too.
	const campaignDispatcher = new CampaignDispatcher(services);
	const appointmentReminders = new AppointmentReminders(services);
	// Files' text for the search is read after every request too.
	const documentText = new DocumentText(services);
	// The catch-all mailbox: tests drop raw messages in and read them like the worker does.
	const mailbox = new MemoryInbound();
	const inbound = incomingMail(services, mailbox, 'in.clinks.test');
	let nextIp = 1;

	/** A browser: keeps the refresh cookie between calls and has its own address. */
	function client() {
		const ip = `10.0.0.${nextIp++}`;
		let cookie: string | null = null;
		return {
			get cookie() {
				return cookie;
			},
			set cookie(value: string | null) {
				cookie = value;
			},
			async call(
				method: string,
				path: string,
				options: { body?: unknown; token?: string | null; headers?: Record<string, string> } = {},
			) {
				const headers: Record<string, string> = {
					'X-Forwarded-For': ip,
					'X-Clinks-Client': 'web',
					'User-Agent': 'vitest',
					...options.headers,
				};
				if (options.body !== undefined)
					headers['Content-Type'] = options.body instanceof Blob ? 'application/octet-stream' : 'application/json';
				if (options.token) headers.Authorization = `Bearer ${options.token}`;
				if (cookie) headers.Cookie = cookie;
				const response = await app.request(path, {
					method,
					headers,
					body:
						options.body === undefined
							? undefined
							: options.body instanceof Blob
								? options.body
								: JSON.stringify(options.body),
				});
				await campaignDispatcher.dispatch();
				await appointmentReminders.dispatch();
				await mailWorker.drain();
				await documentText.drain();
				const setCookie = response.headers.get('set-cookie');
				if (setCookie) cookie = setCookie.includes('Max-Age=0') ? null : setCookie.split(';')[0];
				const text = await response.text();
				return { status: response.status, body: text ? JSON.parse(text) : null, headers: response.headers };
			},
		};
	}

	/** Signs up and verifies an address; returns the browser and its access token. */
	async function signedUp(email: string) {
		const browser = client();
		const signUp = await browser.call('POST', '/auth/sign-up', {
			body: { firstName: 'Test', lastName: 'Person', email, password },
		});
		if (signUp.status !== 201) throw new Error(JSON.stringify(signUp.body));
		const verified = await browser.call('POST', '/auth/verify-email', {
			body: { verificationId: signUp.body.verificationId, code: codeIn(email) },
		});
		if (verified.status !== 200) throw new Error(JSON.stringify(verified.body));
		return { browser, token: verified.body.accessToken as string };
	}

	/** Signs up, creates a tenant and switches into it as its administrator. */
	async function administrator(email: string, tenantName: string) {
		const { browser, token } = await signedUp(email);
		const created = await browser.call('POST', '/tenants', {
			token,
			body: { name: tenantName, industry: 'physio', modules: ['finance', 'planner', 'mail', 'physio', 'spitex'] },
		});
		const switched = await browser.call('POST', '/me/tenant', { token, body: { tenantId: created.body.tenantId } });
		return { browser, token: switched.body.accessToken as string, tenantId: created.body.tenantId as string };
	}

	/** A member of `admin`'s workspace with a custom role of exactly these permissions; returns their token. */
	async function member(admin: { token: string }, email: string, permissions: string[]) {
		const browser = client();
		const role = await browser.call('POST', '/tenant/roles', {
			token: admin.token,
			body: { id: null, name: `Rolle ${email}`, permissions },
		});
		await browser.call('POST', '/tenant/invitations', { token: admin.token, body: { email, roleId: role.body.id } });
		const accepted = await browser.call('POST', `/invitations/${linkTokenIn(email)}/accept`, {
			body: { firstName: 'Mit', lastName: 'Arbeiterin', password },
		});
		return { browser, token: accepted.body.session.accessToken as string };
	}

	function codeIn(email: string): string {
		return /\b([0-9]{6})\b/.exec(mailer.last(email).text)![1];
	}

	function linkTokenIn(email: string): string {
		return decodeURIComponent(/(?:token=|invitation\/)([A-Za-z0-9_%-]+)/.exec(mailer.last(email).text)![1]);
	}

	return {
		app,
		db,
		media,
		owner,
		tokens,
		mailer,
		relay,
		dns,
		/** What signs the links in mails, for a test that needs a link without sending the mail. */
		services: { secrets: services.secrets },
		checkWeeklyPlans: async (now: Date) => {
			const { checkWeeklyPlans } = await import('../../src/services/spitex/weekly-treatments.ts');
			return checkWeeklyPlans({ ...services, now: () => now });
		},
		processMediaPayments: async () => {
			const { processMediaPayments } = await import('../../src/services/media/payment-reconcile.ts');
			await processMediaPayments(services);
		},
		/** The services' settings, for a test that changes one (and sets it back). */
		config: services.config as typeof services.config & { MAIL_UNDO_SECONDS?: number; FCM_SERVICE_ACCOUNT?: string },
		mailWorker,
		mailQueue: outboxQueue(services),
		campaignDispatcher,
		appointmentReminders,
		mailbox,
		inbound,
		clock,
		client,
		signedUp,
		administrator,
		member,
		codeIn,
		linkTokenIn,
		totp: (secret: string) =>
			generateHOTP(decodeBase32IgnorePadding(secret), BigInt(Math.floor((Date.now() + clock.offset) / 30_000)), 6),
		async stop() {
			await db.destroy();
			await limits.destroy();
			await owner.destroy();
			await database.drop();
		},
	};
}

export type Api = Awaited<ReturnType<typeof startApi>>;
