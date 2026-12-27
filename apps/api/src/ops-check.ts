/**
 * Preflight before go-live: checks the private environment files of a deployment, then (unless --offline) the
 * services they point to. Messages are German, for the operator. Exit status 1 when anything must be fixed.
 *
 *   pnpm ops:check -- --config-dir /etc/clinks [--offline | --read-only]
 */
import { GetObjectLockConfigurationCommand } from '@aws-sdk/client-s3';
import { createDb } from '@clinks/db/client';
import { sql } from 'kysely';
import nodemailer from 'nodemailer';
import { resolveTxt } from 'node:dns/promises';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs, parseEnv } from 'node:util';
import Stripe from 'stripe';
import { z, ZodError } from 'zod';
import { billingConfig } from './billing-config.ts';
import { billingGroup, checkPrices } from './billing-check.ts';
import { loadConfig } from './config.ts';
import { hasDefaultRetention } from './object-lock.ts';
import { ObjectStore } from './object-store.ts';

export type Status = 'ok' | 'warn' | 'fail';
export interface Check {
	group: string;
	status: Status;
	text: string;
	/** What to do about it. */
	hint?: string;
}
export interface EnvFiles {
	api: Record<string, string | undefined>;
	collab: Record<string, string | undefined>;
	powersync: Record<string, string | undefined>;
}

const files = ['api', 'collab', 'powersync'] as const;

export async function readEnvFiles(dir: string): Promise<{ env: EnvFiles; missing: string[] }> {
	const env = { api: {}, collab: {}, powersync: {} } as EnvFiles;
	const missing: string[] = [];
	for (const name of files) {
		try {
			env[name] = parseEnv(await readFile(join(dir, `${name}.env`), 'utf8'));
		} catch {
			missing.push(`${name}.env`);
		}
	}
	return { env, missing };
}

const isHttps = (value: string | undefined) => {
	try {
		return new URL(value ?? '').protocol === 'https:';
	} catch {
		return false;
	}
};

/** Nodemailer derives implicit TLS from the protocol. A query parameter cannot override smtp:. */
function smtpTls(address: string | undefined): boolean {
	const url = URL.parse(address ?? '');
	if (!url?.hostname || (url.protocol !== 'smtps:' && url.protocol !== 'smtp:')) return false;
	const params = url.searchParams;
	const implicit = url.protocol === 'smtps:';
	const matches = (name: string, expected: boolean) => {
		const values = params.getAll(name);
		return values.length === 0 || (values.length === 1 && values[0] === String(expected));
	};
	return (
		matches('secure', implicit) &&
		matches('ignoreTLS', false) &&
		matches('opportunisticTLS', false) &&
		matches('tls.rejectUnauthorized', true) &&
		(implicit || (params.has('requireTLS') && matches('requireTLS', true)))
	);
}

/** Checks that need no network: presence, formats and that the three files agree. */
export function configChecks({ api, collab, powersync }: EnvFiles): Check[] {
	const checks: Check[] = [];
	const add = (group: string, ok: boolean | Status, text: string, hint?: string) =>
		checks.push({ group, status: ok === true ? 'ok' : ok === false ? 'fail' : ok, text, ...(ok !== true && { hint }) });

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
	return checks;
}

const problemText: Record<string, string> = {
	unreachable: 'Bucket nicht erreichbar',
	credentials: 'Zugangsdaten werden abgelehnt',
	bucket: 'Bucket existiert nicht',
	versioning: 'Versionierung ist aus',
	write: 'Schreiben, Lesen oder Löschen schlägt fehl',
	cors: 'CORS erlaubt dem Browser keine Uploads von WEB_ORIGIN',
	secret: 'Schlüssel nicht lesbar',
};

async function attempt(
	checks: Check[],
	group: string,
	text: string,
	work: () => Promise<boolean | string>,
	hint: string,
) {
	try {
		const result = await work();
		checks.push(
			result === true
				? { group, status: 'ok', text }
				: { group, status: 'fail', text, hint: typeof result === 'string' ? result : hint },
		);
	} catch {
		// Transport errors can include entire connection strings or replies containing credentials.
		checks.push({ group, status: 'fail', text, hint });
	}
}

const signingKey = z.object({
	kid: z.string().min(1),
	kty: z.literal('OKP'),
	crv: z.literal('Ed25519'),
	x: z.string().length(43),
});
const publishedKeys = z.object({ keys: z.array(signingKey.extend({ d: z.never().optional() })).min(1) });

async function publicResponse(url: string): Promise<Response> {
	const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(10_000) });
	if (response.status !== 200 || response.redirected) {
		await response.body?.cancel();
		throw new Error('Unexpected HTTP response');
	}
	return response;
}

/** Talks to the database, bucket, mail server, Stripe and — once deployed — the public endpoints. */
export async function connectionChecks({ api, powersync }: EnvFiles, { readOnly = false } = {}): Promise<Check[]> {
	const checks: Check[] = [];
	const d = 'Datenbank';
	if (api.DATABASE_URL) {
		const db = createDb(api.DATABASE_URL, { max: 1 });
		await attempt(
			checks,
			d,
			'Verbindung als API-Login',
			async () => {
				const { rows } = await sql<{ superuser: boolean; bypass: boolean; member: boolean }>`
				SELECT rolsuper AS superuser, rolbypassrls AS bypass, pg_has_role(current_user, 'clinks_app', 'member') AS member
				FROM pg_roles WHERE rolname = current_user`.execute(db);
				const role = rows[0];
				if (!role?.member) return 'Login ist nicht Mitglied von clinks_app.';
				if (role.superuser || role.bypass) return 'Login darf RLS umgehen (Superuser oder BYPASSRLS) — entziehen.';
				return true;
			},
			'DATABASE_URL, Netzwerk und TLS prüfen.',
		);
		await attempt(
			checks,
			d,
			'Migrationen eingespielt',
			async () => {
				const { rows } = await sql<{ name: string }>`SELECT to_regclass('auth.storage_configs')::text AS name`.execute(
					db,
				);
				return rows[0]?.name ? true : 'Mit dem Eigentümer-Login `pnpm db:migrate` ausführen.';
			},
			'Mit dem Eigentümer-Login `pnpm db:migrate` ausführen.',
		);
		await attempt(
			checks,
			d,
			'Logische Replikation aktiv (wal_level=logical)',
			async () => {
				const { rows } = await sql<{ wal: string }>`SELECT current_setting('wal_level') AS wal`.execute(db);
				return (
					rows[0]?.wal === 'logical' || 'Beim Anbieter logische Replikation aktivieren (Voraussetzung für PowerSync).'
				);
			},
			'Beim Anbieter logische Replikation aktivieren.',
		);
		await attempt(
			checks,
			d,
			'Publikation für PowerSync vorhanden',
			async () => {
				const { rows } = await sql<{
					n: number;
				}>`SELECT count(*)::int AS n FROM pg_publication WHERE pubname = 'powersync'`.execute(db);
				return rows[0]?.n === 1 || 'Publikation `powersync` fehlt — Migrationen mit dem Eigentümer einspielen.';
			},
			'Migrationen prüfen.',
		);
		await db.destroy();
	}
	if (powersync.PS_DATA_SOURCE_URI) {
		const replication = createDb(powersync.PS_DATA_SOURCE_URI, { max: 1 });
		await attempt(
			checks,
			d,
			'Replikations-Login für PowerSync',
			async () => {
				const { rows } = await sql<{
					replication: boolean;
				}>`SELECT rolreplication AS replication FROM pg_roles WHERE rolname = current_user`.execute(replication);
				return (
					rows[0]?.replication || 'Dem Login das Recht REPLICATION geben (beim verwalteten Postgres über den Anbieter).'
				);
			},
			'PS_DATA_SOURCE_URI prüfen.',
		);
		await replication.destroy();
	}

	const s = 'Dokumenten-Bucket';
	if (api.S3_BUCKET && api.S3_ENDPOINT && api.AWS_ACCESS_KEY_ID && api.AWS_SECRET_ACCESS_KEY) {
		const store = new ObjectStore({
			bucket: api.S3_BUCKET,
			endpoint: api.S3_ENDPOINT,
			region: api.S3_REGION ?? 'us-east-1',
			credentials: { accessKeyId: api.AWS_ACCESS_KEY_ID, secretAccessKey: api.AWS_SECRET_ACCESS_KEY },
		});
		await attempt(
			checks,
			s,
			readOnly
				? 'Erreichbar, versioniert, CORS für WEB_ORIGIN'
				: 'Erreichbar, versioniert, beschreibbar, CORS für WEB_ORIGIN',
			async () => {
				const problems = await store.check(api.WEB_ORIGIN ?? '', { readOnly });
				return (
					problems.length === 0 ||
					problems.map((problem) => problemText[problem] ?? problem).join('; ') +
						' — mit `node apps/api/src/init-bucket.ts` einrichten.'
				);
			},
			'S3_ENDPOINT und Zugangsdaten prüfen.',
		);
		if (readOnly)
			checks.push({
				group: s,
				status: 'warn',
				text: 'Schreibprobe ausgelassen.',
				hint: 'Zum Prüfen von Schreiben, Lesen und Löschen den Check einmal ohne --read-only ausführen.',
			});
		await attempt(
			checks,
			s,
			'Object Lock mit Standardaufbewahrung für neue Versionen',
			async () => {
				const lock = await store.client.send(new GetObjectLockConfigurationCommand({ Bucket: store.bucket }));
				return (
					hasDefaultRetention(lock.ObjectLockConfiguration) ||
					'Object Lock und eine Standardregel mit freigegebenem Modus und positiver Dauer in Tagen oder Jahren prüfen.'
				);
			},
			'Leserechte und Unterstützung für Object Lock beim Anbieter prüfen.',
		);
	}

	if (smtpTls(api.SMTP_URL))
		await attempt(
			checks,
			'E-Mail',
			'SMTP-Server nimmt die Anmeldung an',
			async () => (await nodemailer.createTransport(api.SMTP_URL!).verify()) === true,
			'SMTP_URL (Benutzer, Passwort, Port und TLS-Modus) prüfen.',
		);

	if (smtpTls(api.SMTP_RELAY_URL)) {
		const include = api.MAIL_SPF_INCLUDE ?? '_spf.clinks.ch';
		await attempt(
			checks,
			'E-Mail',
			'Relay für eigene Absender-Domains nimmt die Anmeldung an',
			async () => (await nodemailer.createTransport(api.SMTP_RELAY_URL!).verify()) === true,
			'SMTP_RELAY_URL des Versanddienstes prüfen (Benutzer, Passwort, Port).',
		);
		await attempt(
			checks,
			'E-Mail',
			'SPF-Sammeleintrag für den Relay-Versand ist veröffentlicht',
			async () => (await resolveTxt(include)).some((parts) => parts.join('').startsWith('v=spf1')),
			'TXT-Eintrag mit «v=spf1 include:<SPF des Versanddienstes> ~all» anlegen; Kundendomains verweisen darauf.',
		);
	}

	const billing = billingConfig(api);
	if (billing.kind === 'enabled') {
		const stripe = new Stripe(billing.key, { timeout: 10000, maxNetworkRetries: 0 });
		checks.push(...(await checkPrices(stripe, billing.prices, billing.live)));
	}

	const o = 'Öffentliche Adressen';
	if (isHttps(api.TOKEN_ISSUER)) {
		const issuer = api.TOKEN_ISSUER!.replace(/\/$/, '');
		await attempt(
			checks,
			o,
			'API antwortet (/health)',
			async () => {
				const response = await publicResponse(`${issuer}/health`);
				return z.object({ status: z.literal('ok') }).safeParse(await response.json()).success;
			},
			'Erst nach dem Deployment prüfbar; DNS und Caddy kontrollieren.',
		);
		await attempt(
			checks,
			o,
			'JWKS enthält den aktuellen Signaturschlüssel',
			async () => {
				const response = await publicResponse(`${issuer}/.well-known/jwks.json`);
				const { keys } = publishedKeys.parse(await response.json());
				const expected = signingKey.parse(JSON.parse(api.SIGNING_KEY ?? '{}'));
				return (
					keys.some((key) => key.kid === expected.kid && key.x === expected.x) ||
					'Die laufende API nutzt einen anderen Signaturschlüssel als api.env.'
				);
			},
			'Erst nach dem Deployment prüfbar.',
		);
	}
	if (isHttps(api.WEB_ORIGIN))
		await attempt(
			checks,
			o,
			'Web-App mit HSTS und Content Security Policy',
			async () => {
				const response = await publicResponse(api.WEB_ORIGIN!);
				const html = await response.text();
				if (
					!/(?:^|;)\s*max-age\s*=\s*[1-9]\d*\s*(?:;|$)/i.test(response.headers.get('strict-transport-security') ?? '')
				)
					return 'HSTS-Header fehlt — Caddyfile aus infra/production verwenden.';
				return (
					Boolean(response.headers.get('content-security-policy')?.trim()) ||
					/<meta\s+http-equiv=["']content-security-policy["']\s+content=["'][^"']+/i.test(html) ||
					'CSP fehlt — Web-App mit `pnpm --filter @clinks/web build` neu bauen.'
				);
			},
			'Erst nach dem Deployment prüfbar.',
		);
	return checks;
}

const symbol: Record<Status, string> = { ok: '✓', warn: '!', fail: '✗' };

export function report(checks: Check[]): string {
	const lines: string[] = [];
	let group = '';
	for (const check of checks) {
		if (check.group !== group) lines.push('', check.group);
		group = check.group;
		lines.push(`  ${symbol[check.status]} ${check.text}`);
		if (check.hint) lines.push(`      → ${check.hint}`);
	}
	const failed = checks.filter((check) => check.status === 'fail').length;
	const warned = checks.filter((check) => check.status === 'warn').length;
	lines.push(
		'',
		failed
			? `${failed} Punkt(e) müssen behoben werden, ${warned} Hinweis(e).`
			: `Technische Prüfung bestanden. ${warned} Hinweis(e).`,
	);
	lines.push('Die Freigaben für den Pilot und für Zahlungen erfolgen separat.');
	return lines.join('\n');
}

if (import.meta.main) {
	// `pnpm ops:check -- …` hands the `--` through.
	const args = process.argv.slice(2).filter((arg) => arg !== '--');
	const { values } = parseArgs({
		args,
		options: { 'config-dir': { type: 'string' }, offline: { type: 'boolean' }, 'read-only': { type: 'boolean' } },
	});
	const given = values['config-dir'] ?? process.env.CONFIG_DIR;
	if (!given) {
		console.error('Bitte den Ordner mit api.env, collab.env und powersync.env angeben: --config-dir /pfad');
		process.exit(2);
	}
	// pnpm runs the script inside apps/api; relative paths mean the folder the operator called it from.
	const dir = resolve(process.env.INIT_CWD ?? '.', given);
	const { env, missing } = await readEnvFiles(dir);
	const checks: Check[] = missing.map((name) => ({
		group: 'Dateien',
		status: 'fail' as const,
		text: `${name} fehlt in ${dir}`,
		hint: `Vorlage: infra/production/env/${name}.example`,
	}));
	checks.push(...configChecks(env));
	if (values.offline)
		checks.push({
			group: 'Prüfumfang',
			status: 'warn',
			text: 'Offline geprüft. Die Verbindungen zu den Diensten sind ungeprüft.',
		});
	else checks.push(...(await connectionChecks(env, { readOnly: values['read-only'] })));
	console.log(report(checks));
	process.exit(checks.some((check) => check.status === 'fail') ? 1 : 0);
}
