import { ZodError } from 'zod';
import { billingConfig } from '../billing-config.ts';
import { loadConfig } from '../config.ts';
import { billingGroup } from './billing.ts';
import type { EnvFiles, Settings } from './env.ts';
import type { AddCheck, Check } from './result.ts';
import { isHttps, smtpTls } from './urls.ts';

function apiSettings(api: Settings, add: AddCheck) {
	const g = 'Konfiguration api.env';
	try {
		loadConfig({ ...api, NODE_ENV: 'production' });
		add(g, true, 'Pflichtwerte für den Produktionsstart vorhanden');
	} catch (error) {
		const issues =
			error instanceof ZodError ? error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`) : [];
		add(
			g,
			false,
			'API würde nicht starten',
			issues.length ? issues.join('; ') : error instanceof Error ? error.message : String(error),
		);
	}
	try {
		const jwk = JSON.parse(api.SIGNING_KEY ?? '');
		// Ed25519 keys are 32 bytes: 43 characters in base64url.
		add(
			g,
			Boolean(jwk.kid && jwk.crv === 'Ed25519' && jwk.d?.length === 43 && jwk.x?.length === 43),
			'SIGNING_KEY ist ein privater Ed25519-Schlüssel mit kid',
			'Mit `pnpm --filter @clinks/api keys` erzeugen.',
		);
	} catch {
		add(
			g,
			false,
			'SIGNING_KEY ist kein JSON-Schlüssel',
			'Mit `pnpm --filter @clinks/api keys` erzeugen und in einfache Anführungszeichen setzen.',
		);
	}
	add(
		g,
		Buffer.from(api.STORAGE_SECRET_KEY ?? '', 'base64').length === 32,
		'STORAGE_SECRET_KEY hat 32 Byte',
		'Mit `pnpm --filter @clinks/api keys` erzeugen. Später nicht mehr ändern: gespeicherte Mandanten-Schlüssel würden unlesbar.',
	);
	for (const key of ['WEB_ORIGIN', 'TOKEN_ISSUER', 'S3_ENDPOINT'] as const)
		add(g, isHttps(api[key]), `${key} verwendet HTTPS`, 'Öffentliche https://-Adresse eintragen.');
	add(
		g,
		Boolean(api.AWS_ACCESS_KEY_ID && api.AWS_SECRET_ACCESS_KEY),
		'Zugangsdaten für den Dokumenten-Bucket gesetzt',
		'AWS_ACCESS_KEY_ID und AWS_SECRET_ACCESS_KEY für den Dokumentenspeicher eintragen.',
	);
	const user = (() => {
		try {
			return decodeURIComponent(new URL(api.DATABASE_URL ?? '').username);
		} catch {
			return '';
		}
	})();
	add(
		g,
		user === 'clinks_api',
		'API verbindet sich als clinks_api, nicht als Eigentümer',
		'DATABASE_URL auf das Login clinks_api stellen (ohne Superuser, ohne BYPASSRLS).',
	);
	const mailHint = 'smtps://…:465 oder smtp://…:587?requireTLS=true mit Zertifikatsprüfung verwenden.';
	add(g, smtpTls(api.SMTP_URL), 'SMTP mit TLS', mailHint);
	if (api.SMTP_RELAY_URL) add(g, smtpTls(api.SMTP_RELAY_URL), 'SMTP-Relay mit TLS', mailHint);
}
function paymentSettings(api: Settings, add: AddCheck) {
	const billing = billingConfig(api);
	if (billing.kind === 'disabled')
		add(
			billingGroup,
			'warn',
			'Stripe nicht eingerichtet: Abos können nicht gebucht werden',
			'STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET und STRIPE_PRICES setzen.',
		);
	else if (billing.kind === 'invalid')
		add(billingGroup, false, 'Ungültige Stripe-Konfiguration verhindert den API-Start', billing.hint);
	else {
		add(
			billingGroup,
			billing.live ? true : 'warn',
			billing.live ? 'Live-Schlüssel' : 'Testmodus-Schlüssel',
			'Für echte Zahlungen den Live-Schlüssel, den Live-Webhookschlüssel und den Live-Katalog einsetzen.',
		);
		add(billingGroup, true, 'Webhook-Secret und Preiskatalog sind formal vollständig');
	}
}
function serviceSettings({ api, collab, powersync }: EnvFiles, add: AddCheck) {
	const c = 'Konfiguration collab.env';
	add(c, Boolean(collab.DATABASE_URL), 'DATABASE_URL gesetzt', 'Dasselbe eingeschränkte Login wie die API verwenden.');
	add(
		c,
		collab.TOKEN_ISSUER === api.TOKEN_ISSUER && collab.TOKEN_AUDIENCE === (api.TOKEN_AUDIENCE ?? 'clinks'),
		'TOKEN_ISSUER und TOKEN_AUDIENCE wie in api.env',
		'Beide Werte aus api.env übernehmen.',
	);
	const jwks = `${(api.TOKEN_ISSUER ?? '').replace(/\/$/, '')}/.well-known/jwks.json`;
	add(c, collab.JWKS_URL === jwks, 'JWKS_URL zeigt auf die öffentliche API', `JWKS_URL=${jwks}`);

	const p = 'Konfiguration powersync.env';
	add(
		p,
		Boolean(powersync.PS_DATA_SOURCE_URI) && powersync.PS_DATA_SOURCE_URI !== api.DATABASE_URL,
		'Eigenes Replikations-Login',
		'PS_DATA_SOURCE_URI mit einem eigenen Replikations-Login (nur SELECT auf die publizierten Tabellen).',
	);
	add(
		p,
		Boolean(powersync.PS_STORAGE_SOURCE_URI),
		'Metadaten-Datenbank gesetzt',
		'PS_STORAGE_SOURCE_URI auf eine eigene, beschreibbare Datenbank stellen.',
	);
	add(p, powersync.PS_JWKS_URI === jwks, 'PS_JWKS_URI zeigt auf die öffentliche API', `PS_JWKS_URI=${jwks}`);
	add(
		p,
		(powersync.PS_ADMIN_TOKEN ?? '').length >= 32,
		'PS_ADMIN_TOKEN ist lang genug',
		'Zufällig erzeugen, z. B. `openssl rand -hex 32`.',
	);
}
/** Checks that need no network: presence, formats and that the three files agree. */
export function configChecks(env: EnvFiles): Check[] {
	const checks: Check[] = [];
	const add: AddCheck = (group, ok, text, hint) =>
		checks.push({ group, status: ok === true ? 'ok' : ok === false ? 'fail' : ok, text, ...(ok !== true && { hint }) });

	apiSettings(env.api, add);
	paymentSettings(env.api, add);
	serviceSettings(env, add);
	return checks;
}
