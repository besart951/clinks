import type { SessionResponse, SignInResponse } from '@clinks/contracts/account/sign-in';
import type { ApiRequests } from '../data/http.ts';

type Challenge = Extract<SignInResponse, { status: 'two_factor' }>;
type PhoneResponse = { status: 'pending' | 'denied' } | { status: 'authenticated'; session: SessionResponse };

/** A phone poll and a backup code belong to one challenge. A cancelled response may
 * already have set a refresh cookie, so close it without importing the account. */
export class LoginChallenge {
	#current: Challenge | null = null;

	constructor(
		private readonly client: ApiRequests,
		private readonly discard: () => Promise<void>,
	) {}

	get number() {
		return this.#current?.phone?.number ?? null;
	}

	begin(challenge: Challenge) {
		this.#current = challenge;
	}

	cancel() {
		this.#current = null;
	}

	async poll() {
		const current = this.#current;
		if (!current?.phone) return 'denied' as const;
		const result = await this.client.request<PhoneResponse>('POST', '/auth/phone', {
			challengeId: current.challengeId,
			secret: current.phone.secret,
		});
		if (result.status !== 'authenticated') return current === this.#current ? result.status : ('denied' as const);
		return (await this.#accept(current, result.session)) ?? ('denied' as const);
	}

	async confirm(code: string) {
		const current = this.#current;
		if (!current) return null;
		const session = await this.client.request<SessionResponse>('POST', '/auth/two-factor', {
			challengeId: current.challengeId,
			code,
		});
		return this.#accept(current, session);
	}

	async #accept(challenge: Challenge, session: SessionResponse) {
		if (challenge !== this.#current) {
			await this.discard();
			return null;
		}
		this.cancel();
		return session;
	}
}
