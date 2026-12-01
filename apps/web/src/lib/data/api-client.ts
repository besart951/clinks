import type { ErrorResponse, SessionResponse } from '@clinks/contracts/auth';
import { MockApiError, type ErrorCode } from './database.ts';

const statusCodes: { [status: number]: ErrorCode } = {
	400: 'validation',
	401: 'unauthorized',
	403: 'forbidden',
	404: 'not_found',
	409: 'conflict',
	410: 'validation',
	413: 'validation',
	423: 'locked',
	429: 'rate_limited',
};

/**
 * Talks to the CLinks API. The access token lives only in memory; the refresh token is an HttpOnly cookie
 * the browser sends to /auth itself, so no script on the page can read either from storage.
 */
export class ApiClient {
	readonly #baseUrl: string;
	readonly #locale: () => string;
	readonly #localize: (key: string) => string;
	#accessToken: string | null = null;
	#expiresAt = 0;
	#generation = 0;
	#refreshing: Promise<boolean> | null = null;

	constructor(baseUrl: string, locale: () => string, localize: (key: string) => string) {
		this.#baseUrl = baseUrl.replace(/\/$/, '');
		this.#locale = locale;
		this.#localize = localize;
	}

	localError(key: string) {
		return new MockApiError('validation', this.#localize(key));
	}

	get signedIn(): boolean {
		return this.#accessToken !== null;
	}

	/** Errors come back as `MockApiError` with the API's localized message, like the mock API's. */
	async request<T>(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
		return this.#read(method, path, body, async (response) => {
			const text = response.status === 204 ? '' : await response.text();
			return (text ? JSON.parse(text) : undefined) as T;
		});
	}

	download(path: string): Promise<Blob> {
		return this.#read('GET', path, undefined, (response) => response.blob());
	}

	/** Capability-only endpoints must never receive or renew an employee session. */
	async publicPost<T>(path: string, body: unknown): Promise<T> {
		const response = await this.#send('POST', path, body, true);
		if (!response.ok) throw await toError(response, this.#localize('error.internal'));
		return (await response.json()) as T;
	}

	async #read<T>(method: string, path: string, body: unknown, read: (response: Response) => Promise<T>) {
		const generation = this.#generation;
		let response = await this.#send(method, path, body);
		if (
			response.status === 401 &&
			generation === this.#generation &&
			this.#accessToken &&
			!path.startsWith('/auth/') &&
			(await this.refresh()) &&
			generation === this.#generation
		)
			response = await this.#send(method, path, body);
		if (!response.ok) throw await toError(response, this.#localize('error.internal'));
		const result = await read(response);
		if (generation !== this.#generation) throw this.localError('error.ws.unavailable');
		return result;
	}

	/** Keeps the session the API just opened. */
	adopt(session: SessionResponse) {
		this.#generation += 1;
		this.#refreshing = null;
		this.#setToken(session);
	}
	#setToken(session: SessionResponse) {
		this.#accessToken = session.accessToken;
		this.#expiresAt = new Date(session.expiresAt).getTime();
	}

	/** A valid access token for other services (PowerSync); renewed a minute before it expires. */
	async accessToken(): Promise<string | null> {
		if (this.#accessToken && this.#expiresAt - Date.now() > 60_000) return this.#accessToken;
		return (await this.refresh()) ? this.#accessToken : null;
	}

	/** A new access token from the refresh cookie; one request at a time, even if many calls hit a 401 together. */
	refresh(): Promise<boolean> {
		if (!this.#refreshing) {
			const generation = this.#generation;
			const pending = this.#send('POST', '/auth/refresh', {})
				.then(async (response) => {
					if (generation !== this.#generation) return false;
					if (!response.ok) {
						if (response.status === 401) {
							this.#accessToken = null;
							this.#expiresAt = 0;
						}
						if (response.status !== 401) throw await toError(response, this.#localize('error.internal'));
						return false;
					}
					const session = (await response.json()) as SessionResponse;
					if (generation !== this.#generation) return false;
					this.#setToken(session);
					return true;
				})
				.finally(() => {
					if (this.#refreshing === pending) this.#refreshing = null;
				});
			this.#refreshing = pending;
		}
		return this.#refreshing;
	}

	forget() {
		this.#generation += 1;
		this.#refreshing = null;
		this.#accessToken = null;
		this.#expiresAt = 0;
	}

	async #send(method: string, path: string, body: unknown, anonymous = false): Promise<Response> {
		const headers: Record<string, string> = { 'X-Clinks-Client': 'web', 'Accept-Language': this.#locale() };
		const form = body instanceof FormData;
		if (body !== undefined && !form) headers['Content-Type'] = 'application/json';
		if (!anonymous && this.#accessToken) headers.Authorization = `Bearer ${this.#accessToken}`;
		try {
			return await fetch(this.#baseUrl + path, {
				method,
				headers,
				body: form ? body : body === undefined ? undefined : JSON.stringify(body),
				credentials: anonymous ? 'omit' : 'include',
				cache: anonymous ? 'no-store' : 'default',
			});
		} catch {
			throw new MockApiError('offline', this.#localize('error.ws.offline'));
		}
	}
}

async function toError(response: Response, fallback: string): Promise<MockApiError> {
	const parsed = (await response.json().catch(() => null)) as Partial<ErrorResponse> | null;
	const code = statusCodes[response.status] ?? 'internal';
	return new MockApiError(
		code,
		parsed?.error?.message || response.statusText || fallback,
		parsed?.error?.fields ?? {},
		parsed?.error?.code,
	);
}
