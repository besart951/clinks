import { recipientRequests } from './http/recipient.ts';
import type { RecipientRequests, ApiRequests, Downloads, AccessTokens, LocalErrors, SessionTokens } from './http.ts';
import type { SessionResponse } from '@clinks/contracts/account/sign-in';
import { ApiError } from './api-error.ts';
import { SessionCredentials } from './http/credentials.ts';
import { jsonBody, browserTransport, type SendRequest, toError } from './http/transport.ts';

/** Routes workspace requests through one session. A 401 may retry once with renewed credentials. */
export class ApiClient implements ApiRequests, Downloads, AccessTokens, LocalErrors, SessionTokens {
	readonly #localize: (key: string) => string;
	readonly recipient: RecipientRequests;
	readonly #session: SessionCredentials;
	readonly #send: SendRequest;

	constructor(
		baseUrl: string,
		locale: () => string,
		localize: (key: string) => string,
		send = browserTransport(baseUrl, locale, localize),
	) {
		this.#localize = localize;
		this.#send = send;
		this.recipient = recipientRequests(send, localize);
		this.#session = new SessionCredentials(async (token) => {
			const response = await send({ method: 'POST', path: '/auth/refresh', body: {}, token });
			if (response.status === 401) return null;
			if (!response.ok) throw await toError(response, localize('error.internal'));
			return (await response.json()) as SessionResponse;
		});
	}
	localError(key: string) {
		return new ApiError('validation', this.#localize(key));
	}
	get signedIn() {
		return this.#session.signedIn;
	}
	adopt(session: SessionResponse) {
		this.#session.adopt(session);
	}
	refresh() {
		return this.#session.refresh();
	}
	forget() {
		this.#session.forget();
	}
	accessToken() {
		return this.#session.accessToken();
	}

	/** Errors come back as `ApiError` with the API's localized message, like the mock API's. */
	async request<T>(
		method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
		path: string,
		body?: unknown,
		signal?: AbortSignal,
	): Promise<T> {
		return this.#read(method, path, body, jsonBody<T>, signal);
	}

	download(path: string): Promise<Blob> {
		return this.#read('GET', path, undefined, (response) => response.blob());
	}

	async #read<T>(
		method: string,
		path: string,
		body: unknown,
		read: (response: Response) => Promise<T>,
		signal?: AbortSignal,
	) {
		const session = this.#session.capture();
		const send = (token: string | null) => {
			signal?.throwIfAborted();
			return this.#send({ method, path, body, signal, token });
		};
		let response = await send(session.token);
		signal?.throwIfAborted();
		if (response.status === 401 && !path.startsWith('/auth/')) {
			const token = await session.retryToken();
			if (token && session.active()) response = await send(token);
		}
		signal?.throwIfAborted();
		if (!response.ok) throw await toError(response, this.#localize('error.internal'));
		const result = await read(response);
		signal?.throwIfAborted();
		if (!session.active()) throw this.localError('error.ws.unavailable');
		return result;
	}
}
