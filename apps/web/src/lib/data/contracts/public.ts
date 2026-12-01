import { publicContract, otpSession, signed, type Submit, type PublicContract } from '@clinks/contracts/contracts';

export interface PublicContractsRepo {
	drawnOnly?: boolean;
	view(): Promise<PublicContract>;
	requestOtp(): Promise<void>;
	verifyOtp(code: string): Promise<void>;
	submit(input: Submit): Promise<{ signedAt: string; sealedPdfAvailable: boolean }>;
	decline(reason: string): Promise<void>;
	pdf(sealed: boolean): Promise<Blob>;
}
export class PublicContractError extends Error {
	constructor(
		readonly status: number,
		message: string,
		readonly code?: string,
	) {
		super(message);
	}
}
export async function publicContractsRepo(
	token: string,
	t: (key: string) => string,
	locale: () => string,
): Promise<PublicContractsRepo> {
	const origin = import.meta.env.VITE_API_URL;
	if (!origin) return (await import('./public-demo.ts')).publicDemo(token, t);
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
