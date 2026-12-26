import { registerMediaPlanRoutes } from './routes/media-plans.ts';
import { registerPlayback } from './routes/media-playback.ts';
import { registerMediaCatalog } from './routes/media-catalog.ts';
import { registerMediaOrders } from './routes/media-orders.ts';
import { registerMediaOfferRoutes } from './routes/media-offers.ts';
import { registerMediaUploads } from './routes/media-uploads.ts';
import { registerMediaViewerRoutes } from './routes/media-viewer.ts';
import { registerMediaRoutes } from './routes/media.ts';
import { registerMediaEditorial } from './routes/media-editorial.ts';
import { registerMediaSettingsRoutes } from './routes/media-settings.ts';
import { registerOrderNoticeRoutes } from './routes/order-notices.ts';
import { registerTourRoutes } from './routes/tour.ts';
import { registerSuggestionRoutes } from './routes/spitex-suggestions.ts';
import { registerVacations } from './routes/vacations.ts';
import { registerCapacityRoutes } from './routes/spitex-capacity.ts';
import { registerReserveRoutes } from './routes/spitex-reserve.ts';
import { registerContractRoutes } from './routes/contracts.ts';
import { OpenAPIHono } from '@hono/zod-openapi';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { createMiddleware } from 'hono/factory';
import { secureHeaders } from 'hono/secure-headers';
import type { Config } from './config.ts';
import { ApiError, unauthorized } from './errors.ts';
import { pickLocale } from './i18n.ts';
import { registerAccountRoutes } from './routes/account.ts';
import { registerBookingRoutes } from './routes/booking.ts';
import { registerAuthRoutes } from './routes/auth.ts';
import { registerBillingRoutes } from './routes/billing.ts';
import { registerFileRoutes } from './routes/files.ts';
import { registerShareRoutes } from './routes/shares.ts';
import { DocumentShares } from './services/document-shares.ts';
import { registerFinanceRoutes } from './routes/finance.ts';
import { registerMailRoutes } from './routes/mail.ts';
import { registerPartyRoutes } from './routes/parties.ts';
import { registerSyncRoutes } from './routes/sync.ts';
import {
	callerOf,
	claimsOf,
	deliverSession,
	errorBody,
	validationHook,
	type Env,
	type RouteDeps,
} from './routes/helpers.ts';
import { AuthService } from './services/auth.ts';
import { BillingService } from './services/billing.ts';
import type { Services } from './services/context.ts';
import { FileService } from './services/files.ts';
import { BankImportService } from './services/bank-imports.ts';
import { MailSettingsService } from './services/mail-settings.ts';
import { MailComposeService } from './services/mail-compose.ts';
import { NewsletterForms, NewsletterSignUp } from './services/newsletter-signup.ts';
import { NewsletterConsents } from './services/newsletter-consents.ts';
import { Campaigns } from './services/campaigns.ts';
import { Unsubscribe } from './services/unsubscribe.ts';
import { AppointmentMailService } from './services/appointment-mail.ts';
import { MailExport } from './services/mail-export.ts';
import { registerNewsletterRoutes } from './routes/newsletter.ts';
import { InvoiceService } from './services/invoices.ts';
import { InvoiceLinks } from './services/invoice-links.ts';
import { SessionService } from './services/sessions.ts';
import { SettingsService } from './services/settings.ts';
import { StorageService } from './services/storage.ts';
import { SyncService } from './services/sync.ts';
import { PartyService } from './services/party-merge.ts';
import { RecordAccess } from './services/record-access.ts';
import { ClientErrors } from './services/client-errors.ts';
import { registerClientErrorRoutes } from './routes/client-errors.ts';
import { TenantService } from './services/tenants.ts';

export interface AppOptions {
	services: Services;
	config: Pick<Config, 'WEB_ORIGIN' | 'COOKIE_SECURE' | 'TRUST_PROXY'> & Partial<Pick<Config, 'ALLOWED_ORIGINS'>>;
}

export function createApp({ services, config }: AppOptions) {
	const sessions = new SessionService(services);
	const deps: RouteDeps = {
		services,
		sessions,
		auth: new AuthService(services, sessions),
		tenants: new TenantService(services, sessions),
		settings: new SettingsService(services),
		storage: new StorageService(services),
		billing: new BillingService(services),
		files: new FileService(services),
		documentShares: new DocumentShares(services),
		invoices: new InvoiceService(services),
		invoiceLinks: new InvoiceLinks(services),
		bankImports: new BankImportService(services),
		mailSettings: new MailSettingsService(services),
		mailCompose: new MailComposeService(services),
		newsletterForms: new NewsletterForms(services),
		newsletterSignUp: new NewsletterSignUp(services),
		newsletterConsents: new NewsletterConsents(services),
		campaigns: new Campaigns(services),
		unsubscribe: new Unsubscribe(services),
		appointmentMail: new AppointmentMailService(services),
		mailExport: new MailExport(services),
		parties: new PartyService(services),
		recordAccess: new RecordAccess(services),
		clientErrors: new ClientErrors(services),
		sync: new SyncService(services),
		caller: (c) => callerOf(c, config.TRUST_PROXY),
		deliver: (c, opened) => deliverSession(c, opened, config.COOKIE_SECURE),
		claims: (c) => claimsOf(c, services, sessions),
	};
	const app = new OpenAPIHono<Env>({ defaultHook: validationHook });
	const allowedOrigins = new Set([config.WEB_ORIGIN, ...(config.ALLOWED_ORIGINS ?? [])]);

	app.use(secureHeaders());
	for (const path of ['/contracts', '/contracts/*', '/account/signature', '/public/contracts/*']) {
		app.use(path, async (c, next) => {
			c.header('Cache-Control', 'no-store');
			await next();
		});
	}
	app.use(
		cors({
			origin: (origin) => (allowedOrigins.has(origin) ? origin : null),
			credentials: true,
			allowHeaders: ['Authorization', 'Content-Type', 'Accept-Language', 'X-Clinks-Client'],
			allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
			maxAge: 600,
		}),
	);

	const limit = (maxSize: number) =>
		bodyLimit({
			maxSize,
			onError: () => {
				throw new ApiError(413, 'error.validation');
			},
		});
	const mediaPartLimit = limit(8 * 1024 * 1024);
	const contractUploadLimit = limit(16 * 1024 * 1024);
	const defaultLimit = limit(1024 * 1024);
	const writeLimit = limit(2 * 1024 * 1024); // One base64-encoded document plus metadata.
	const importLimit = limit(12 * 1024 * 1024); // One legacy browser workspace, including JSON escaping.
	const bankFileLimit = limit(6 * 1024 * 1024); // A month of camt.054 notifications, as text in JSON.
	app.use((c, next) => {
		if (c.req.method === 'PUT' && /^\/media\/(physio|spitex)\/uploads\/[^/]+\/parts\/\d+$/u.test(c.req.path))
			return mediaPartLimit(c, next);
		if (
			c.req.method === 'POST' &&
			(c.req.path === '/contracts/templates/import-docx' ||
				/^\/contracts\/templates\/[^/]+\/versions$/u.test(c.req.path))
		)
			return contractUploadLimit(c, next);
		if (c.req.path === '/sync/import') return importLimit(c, next);
		if (c.req.path === '/finance/bank-imports') return bankFileLimit(c, next);
		if (['/sync/write', '/tenant/settings', '/me/profile'].includes(c.req.path)) return writeLimit(c, next);
		return defaultLimit(c, next);
	});

	app.onError((error, c) => {
		const locale = pickLocale(c.req.header('Accept-Language'));
		if (c.req.path === '/webhooks/stripe')
			console.warn(
				JSON.stringify({ event: 'billing.webhook_failed', status: error instanceof ApiError ? error.status : 500 }),
			);
		if (error instanceof ApiError) return c.json(errorBody(locale, error.key, error.fields), error.status);
		console.error(JSON.stringify({ event: 'api.failure', method: c.req.method, errorType: error.name }));
		return c.json(errorBody(locale, 'error.internal'), 500);
	});
	app.notFound((c) => c.json(errorBody(pickLocale(c.req.header('Accept-Language')), 'error.ws.not_found'), 404));

	/** Requires a valid access token from a device that is still signed in. */
	const signedIn = createMiddleware<Env>(async (c, next) => {
		const claims = await deps.claims(c);
		if (!claims) throw unauthorized();
		c.set('claims', claims);
		await next();
	});

	const me = new OpenAPIHono<Env>({ defaultHook: validationHook });
	me.use(signedIn);

	registerAuthRoutes(app, deps);
	registerAccountRoutes(app, me, deps);
	registerPartyRoutes(me, deps);
	registerReserveRoutes(me, deps);
	registerOrderNoticeRoutes(me, deps);
	registerVacations(me, deps);
	registerCapacityRoutes(me, deps);
	registerSuggestionRoutes(me, deps);
	registerTourRoutes(me, deps);
	registerMediaRoutes(me, deps);
	registerMediaOfferRoutes(app, me, deps);
	registerMediaOrders(app, deps);
	registerMediaUploads(me, deps);
	registerMediaSettingsRoutes(me, deps);
	registerMediaEditorial(me, deps);
	registerMediaCatalog(app, deps);
	registerSyncRoutes(me, deps);
	registerBillingRoutes(app, me, deps);
	registerFileRoutes(me, deps);
	registerShareRoutes(app, me, deps);
	registerBookingRoutes(app, me, deps);
	registerPlayback(app, deps, config.COOKIE_SECURE);
	registerMediaViewerRoutes(app, me, deps, config.COOKIE_SECURE);
	registerMediaPlanRoutes(app, me, deps);
	registerContractRoutes(app, me, deps);
	registerFinanceRoutes(app, me, deps);
	registerMailRoutes(me, deps);
	registerNewsletterRoutes(app, me, deps);
	registerClientErrorRoutes(app, me, deps);

	app.route('/', me);

	app.doc31('/openapi.json', {
		openapi: '3.1.0',
		info: { title: 'CLinks API', version: '0.1.0' },
	});
	app.openAPIRegistry.registerComponent('securitySchemes', 'bearer', {
		type: 'http',
		scheme: 'bearer',
		bearerFormat: 'JWT',
	});

	return app;
}
