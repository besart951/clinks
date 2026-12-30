import { SignJWT, importPKCS8 } from 'jose';
import { z } from 'zod';
import type { DeliverPush } from '../../services/ports/push.ts';

const endpoint = 'https://oauth2.googleapis.com/token';
const serviceAccount = z.object({
	client_email: z.email(),
	project_id: z.string().regex(/^[a-z0-9-]+$/),
	private_key: z.string(),
});
const bearer = z.object({ access_token: z.string(), expires_in: z.number() });

export function firebase(raw: string): DeliverPush {
	const account = serviceAccount.parse(JSON.parse(raw));
	let access = '',
		expires = 0;
	let pending: Promise<void> | undefined;
	async function authorize() {
		const key = await importPKCS8(account.private_key, 'RS256');
		const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/firebase.messaging' })
			.setProtectedHeader({ alg: 'RS256' })
			.setIssuer(account.client_email)
			.setAudience(endpoint)
			.setIssuedAt()
			.setExpirationTime('55m')
			.sign(key);
		const response = await fetch(endpoint, {
			method: 'POST',
			signal: AbortSignal.timeout(5000),
			body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
		});
		if (!response.ok) throw new Error('oauth');
		const credentials = bearer.parse(await response.json());
		access = credentials.access_token;
		expires = Date.now() + (credentials.expires_in - 60) * 1000;
	}
	return async (token, body, ttl) => {
		if (Date.now() >= expires) await (pending ??= authorize().finally(() => (pending = undefined)));
		const message = {
			token,
			notification: { title: 'CLinks', body },
			android: { ttl: ttl + 's', priority: 'HIGH' },
			apns: { headers: { 'apns-expiration': String(Math.floor(Date.now() / 1000) + ttl) } },
		};
		const response = await fetch('https://fcm.googleapis.com/v1/projects/' + account.project_id + '/messages:send', {
			method: 'POST',
			headers: { authorization: 'Bearer ' + access, 'content-type': 'application/json' },
			signal: AbortSignal.timeout(5000),
			body: JSON.stringify({ message }),
		});
		if (response.status === 404 && (await response.text()).includes('UNREGISTERED')) return 'expired';
		if (response.status === 401) expires = 0;
		if (!response.ok) throw new Error('push');
		return 'sent';
	};
}
