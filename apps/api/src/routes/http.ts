import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import type { Config } from '../config.ts';
import { ApiError } from '../errors.ts';
import { pickLocale } from '../i18n.ts';
import { errorBody, type Router } from './helpers.ts';

export function configureHttp(
	app: Router,
	config: Pick<Config, 'WEB_ORIGIN'> & Partial<Pick<Config, 'ALLOWED_ORIGINS'>>,
) {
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

	installErrorHandlers(app);
}

function installErrorHandlers(app: Router) {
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
}
