import type { SessionResponse } from '@clinks/contracts/account/sign-in';
import type { AccessTokens, SessionTokens } from '../http.ts';

type Renewal = (accessToken: string | null) => Promise<SessionResponse | null>;

/** One in-memory login. The server rotates the browser's HttpOnly cookie. */
export class SessionCredentials implements AccessTokens, SessionTokens {
	#current: SessionResponse | null = null;
	#generation = 0;
	#pending: Promise<boolean> | null = null;
	readonly #renew: Renewal;

	constructor(renew: Renewal) {
		this.#renew = renew;
	}

	get signedIn() {
		return this.#current !== null;
	}

	adopt(session: SessionResponse) {
		this.#replace(session);
	}
	forget() {
		this.#replace(null);
	}
	#replace(session: SessionResponse | null) {
		this.#generation++;
		this.#pending = null;
		this.#current = session;
	}

	/** A late 401 can reuse another caller's rotation, but never a replacement login. */
	capture() {
		const generation = this.#generation;
		const initial = this.#current;
		const active = () => generation === this.#generation;
		return {
			token: initial?.accessToken ?? null,
			active,
			retryToken: async () => {
				if (!initial || !active()) return null;
				if (initial === this.#current) await this.refresh();
				return active() ? (this.#current?.accessToken ?? null) : null;
			},
		};
	}

	/** PowerSync and collaboration can renew a login, but cannot restart one after sign-out. */
	async accessToken() {
		const session = this.#current;
		if (!session) return null;
		if (Date.parse(session.expiresAt) - Date.now() > 60_000) return session.accessToken;
		return this.capture().retryToken();
	}
	refresh(): Promise<boolean> {
		if (!this.#pending) {
			const pending = this.#rotate(this.#generation).finally(() => {
				if (this.#pending === pending) this.#pending = null;
			});
			this.#pending = pending;
		}
		return this.#pending;
	}
	async #rotate(generation: number) {
		const current = this.#current;
		const next = await this.#renew(current?.accessToken ?? null);
		if (generation !== this.#generation) return false;
		if (!next || (current?.scopeKey !== undefined && current.scopeKey !== next.scopeKey)) {
			this.forget();
			return false;
		}
		this.#current = next;
		return true;
	}
}
