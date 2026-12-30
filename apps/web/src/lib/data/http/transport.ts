import type { ErrorResponse } from '@clinks/contracts/errors';
import { ApiError, type ErrorCode } from '../api-error.ts';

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

export interface OutgoingRequest {
	method: string;
	path: string;
	token: string | null;
	credentials?: 'omit' | 'include';
	body?: unknown;
	signal?: AbortSignal;
}

export type SendRequest = (input: OutgoingRequest) => Promise<Response>;

/** All authenticated API calls share the same language, client, cookie and body policy. */
export function browserTransport(
	baseUrl: string,
	locale: () => string,
	localize: (key: string) => string,
): SendRequest {
	const base = baseUrl.replace(/\/$/, '');
	return async ({ method, path, body, token, signal, credentials = 'include' }) => {
		const headers: Record<string, string> = { 'X-Clinks-Client': 'web', 'Accept-Language': locale() };
		const form = body instanceof FormData || body instanceof Blob;
		if (body !== undefined && !form) headers['Content-Type'] = 'application/json';
		if (token) headers.Authorization = `Bearer ${token}`;
		const payload = form ? body : body === undefined ? undefined : JSON.stringify(body);
		try {
			return await fetch(base + path, { method, headers, body: payload, credentials, signal });
		} catch {
			signal?.throwIfAborted();
			throw new ApiError('offline', localize(method === 'GET' ? 'error.ws.offline_read' : 'error.ws.offline'));
		}
	};
}

export async function toError(response: Response, fallback: string): Promise<ApiError> {
	const parsed = (await response.json().catch(() => null)) as Partial<ErrorResponse> | null;
	const code = statusCodes[response.status] ?? 'internal';
	return new ApiError(
		code,
		parsed?.error?.message || response.statusText || fallback,
		parsed?.error?.fields ?? {},
		parsed?.error?.code,
	);
}

export async function jsonBody<T>(response: Response): Promise<T> {
	const text = response.status === 204 ? '' : await response.text();
	return (text ? JSON.parse(text) : undefined) as T;
}
