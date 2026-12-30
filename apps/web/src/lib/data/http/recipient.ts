import type { RecipientRequests } from '../http.ts';
import { toError, jsonBody, type SendRequest } from './transport.ts';

/** A token in the link is the only credential. Login and refresh must never replay a one-use action. */
export function recipientRequests(send: SendRequest, localize: (key: string) => string): RecipientRequests {
	return {
		async request<T>(method: 'GET' | 'POST', path: string, body?: unknown, signal?: AbortSignal) {
			signal?.throwIfAborted();
			const response = await send({ method, path, body, token: null, credentials: 'omit', signal });
			signal?.throwIfAborted();
			if (!response.ok) throw await toError(response, localize('error.internal'));
			const result = await jsonBody<T>(response);
			signal?.throwIfAborted();
			return result;
		},
	};
}
