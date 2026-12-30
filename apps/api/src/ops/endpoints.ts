import { z } from 'zod';
import { isHttps } from './urls.ts';
import { attempt } from './probes.ts';
import type { Check } from './result.ts';
import type { Settings } from './env.ts';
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

export const endpointGroup = 'Öffentliche Adressen';
export async function checkEndpoints(checks: Check[], api: Settings) {
	const { TOKEN_ISSUER, WEB_ORIGIN } = api;
	if (isHttps(TOKEN_ISSUER)) {
		const issuer = TOKEN_ISSUER.replace(/\/$/, '');
		await attempt(
			checks,
			endpointGroup,
			'API antwortet (/health)',
			async () => {
				const response = await publicResponse(`${issuer}/health`);
				return z.object({ status: z.literal('ok') }).safeParse(await response.json()).success;
			},
			'Erst nach dem Deployment prüfbar; DNS und Caddy kontrollieren.',
		);
		await attempt(
			checks,
			endpointGroup,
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
	if (isHttps(WEB_ORIGIN))
		await attempt(
			checks,
			endpointGroup,
			'Web-App mit HSTS und Content Security Policy',
			async () => {
				const response = await publicResponse(WEB_ORIGIN);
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
}
