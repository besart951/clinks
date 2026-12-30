import { PublicContractError, type PublicContractsRepo } from './public-repository.ts';
import { publicContract, otpSession, signed } from '@clinks/contracts/contracts';
export function remotePublicContracts(
	origin: string,
	token: string,
	t: (key: string) => string,
	locale: () => string,
): PublicContractsRepo {
	const base = origin.replace(/\/$/, '') + '/public/contracts/sign/' + encodeURIComponent(token);
	const sessionId = crypto.randomUUID();
	let proof = '';
	async function request(suffix = '', body?: unknown) {
		const r = await fetch(base + suffix, {
			method: body === undefined ? 'GET' : 'POST',
			credentials: 'omit',
			cache: 'no-store',
			referrerPolicy: 'no-referrer',
			headers: {
				...(proof ? { Authorization: 'ContractOTP ' + proof } : {}),
				'Accept-Language': locale(),
				...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
			},
			body: body === undefined ? undefined : JSON.stringify(body),
		});
		if (!r.ok) {
			const e = await r.json().catch(() => null);
			throw new PublicContractError(r.status, e?.error?.message ?? t('error.ws.unavailable'), e?.error?.code);
		}
		return r;
	}
	return {
		view: async () => publicContract.parse(await (await request()).json()),
		requestOtp: async () => {
			await request('/otp/request', {});
		},
		verifyOtp: async (code) => {
			proof = otpSession.parse(await (await request('/otp/verify', { code, sessionId })).json()).proof;
		},
		submit: async (input) => signed.parse(await (await request('/submit', input)).json()),
		decline: async (reason) => {
			await request('/decline', { reason });
		},
		pdf: async (sealed) => (await request(sealed ? '/sealed-pdf' : '/base-pdf')).blob(),
	};
}
