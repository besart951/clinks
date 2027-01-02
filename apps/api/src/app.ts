import { registerMediaPlanRoutes } from './routes/media/plans.ts';
import { registerPlayback } from './routes/media/playback.ts';
import { registerMediaCatalog } from './routes/media/catalog.ts';
import { registerMediaOrders } from './routes/media/orders.ts';
import { registerMediaOfferRoutes } from './routes/media/offers.ts';
import { registerMediaUploads } from './routes/media/uploads.ts';
import { registerMediaViewerRoutes } from './routes/media/viewer.ts';
import { registerMediaRoutes } from './routes/media/preview.ts';
import { registerMediaEditorial } from './routes/media/editorial.ts';
import { registerMediaSettingsRoutes } from './routes/media/settings.ts';
import { registerOrderNoticeRoutes } from './routes/spitex/order-notices.ts';
import { registerTourRoutes } from './routes/spitex/tour.ts';
import { registerVisitRuleRoutes } from './routes/spitex/visit-rules.ts';
import { registerVacations } from './routes/vacations.ts';
import { registerCapacityRoutes } from './routes/spitex/capacity.ts';
import { registerReserveRoutes } from './routes/spitex/reserve.ts';
import { registerContractTemplateRoutes } from './routes/contracts/templates.ts';
import { registerContractRoutes } from './routes/contracts/workspace.ts';
import { registerSignatureRoutes } from './routes/contracts/signatures.ts';
import { registerPublicContractRoutes } from './routes/contracts/public.ts';
import { OpenAPIHono } from '@hono/zod-openapi';
import { createMiddleware } from 'hono/factory';
import type { Config } from './config.ts';
import { unauthorized } from './errors.ts';
import { registerMessagingRoutes } from './routes/account/messaging.ts';
import { registerPhoneRoutes } from './routes/account/phones.ts';
import { registerSecurityRoutes } from './routes/account/security.ts';
import { registerTenantRoutes } from './routes/account/tenants.ts';
import { registerTeamRoutes } from './routes/account/team.ts';
import { registerSettingsRoutes } from './routes/account/settings.ts';
import { registerInvitationLinkRoutes } from './routes/account/invitation-links.ts';
import { registerBookingAdminRoutes } from './routes/booking/administration.ts';
import { registerBookingScheduleRoutes } from './routes/booking/schedule.ts';
import { registerBookingInboxRoutes } from './routes/booking/inbox.ts';
import { registerAppointmentRoutes } from './routes/booking/appointments.ts';
import { registerPublicBookingRoutes } from './routes/booking/public.ts';
import { registerPhonePoll, registerAuthRoutes } from './routes/auth/login.ts';
import { registerSystemRoutes } from './routes/system.ts';
import { registerSessionRoutes } from './routes/auth/session.ts';
import { registerBillingRoutes } from './routes/billing.ts';
import { registerFileRoutes } from './routes/documents/files.ts';
import { registerShareRoutes } from './routes/documents/shares.ts';
import { registerInvoiceRoutes } from './routes/finance/invoices.ts';
import { registerBankImportRoutes } from './routes/finance/bank-imports.ts';
import { registerInvoiceLinkRoutes } from './routes/finance/invoice-links.ts';
import { registerMailSettingRoutes } from './routes/mail/settings.ts';
import { registerMailRoutes } from './routes/mail/correspondence.ts';
import { registerPartyRoutes } from './routes/parties.ts';
import { registerSyncRoutes } from './routes/sync.ts';
import { validationHook, type Env } from './routes/helpers.ts';
import type { Services } from './services/context.ts';
import { registerNewsletterRoutes } from './routes/mail/newsletter.ts';
import { registerCampaignRoutes } from './routes/mail/campaigns.ts';
import { registerPublicNewsletterRoutes } from './routes/mail/public-newsletter.ts';
import { registerClientErrorRoutes } from './routes/client-errors.ts';
import { registerPlatformRoutes } from './routes/platform.ts';

export interface AppOptions {
	services: Services;
	config: Pick<Config, 'WEB_ORIGIN' | 'COOKIE_SECURE' | 'TRUST_PROXY'> & Partial<Pick<Config, 'ALLOWED_ORIGINS'>>;
}

import { createDependencies } from './composition/index.ts';
import { configureHttp } from './routes/http.ts';

export function createApp({ services, config }: AppOptions) {
	const deps = createDependencies(services, config);
	const app = new OpenAPIHono<Env>({ defaultHook: validationHook });
	configureHttp(app, config);

	/** Requires a valid access token from a device that is still signed in. */
	const signedIn = createMiddleware<Env>(async (c, next) => {
		const claims = await deps.claims(c);
		if (!claims) throw unauthorized();
		c.set('claims', claims);
		await next();
	});

	const me = new OpenAPIHono<Env>({ defaultHook: validationHook });
	me.use(signedIn);

	registerPhonePoll(app, deps);
	registerSystemRoutes(app, deps);
	registerAuthRoutes(app, deps);
	registerSessionRoutes(app, deps);
	registerMessagingRoutes(me, deps);
	registerPhoneRoutes(me, deps);
	registerSecurityRoutes(me, deps);
	registerTenantRoutes(me, deps);
	registerTeamRoutes(me, deps);
	registerSettingsRoutes(me, deps);
	registerInvitationLinkRoutes(app, deps);
	registerPartyRoutes(me, deps);
	registerReserveRoutes(me, deps);
	registerOrderNoticeRoutes(me, deps);
	registerVacations(me, deps);
	registerCapacityRoutes(me, deps);
	registerVisitRuleRoutes(me, deps);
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
	registerBookingAdminRoutes(me, deps);
	registerBookingScheduleRoutes(me, deps);
	registerBookingInboxRoutes(me, deps);
	registerAppointmentRoutes(app, deps);
	registerPublicBookingRoutes(app, deps);
	registerPlayback(app, deps, config.COOKIE_SECURE);
	registerMediaViewerRoutes(app, me, deps, config.COOKIE_SECURE);
	registerMediaPlanRoutes(app, me, deps);
	registerContractTemplateRoutes(me, deps);
	registerContractRoutes(me, deps);
	registerSignatureRoutes(me, deps);
	registerPublicContractRoutes(app, deps);
	registerInvoiceRoutes(me, deps);
	registerBankImportRoutes(me, deps);
	registerInvoiceLinkRoutes(app, deps);
	registerMailSettingRoutes(me, deps);
	registerMailRoutes(me, deps);
	registerNewsletterRoutes(me, deps);
	registerCampaignRoutes(me, deps);
	registerPublicNewsletterRoutes(app, deps);
	registerClientErrorRoutes(app, me, deps);
	registerPlatformRoutes(me, deps);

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
