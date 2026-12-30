import type { SessionResponse } from '@clinks/contracts/account/sign-in';
import type { ApiError } from './api-error.ts';

export type ApiRequests = HttpRequests<'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'>;
export type RecipientRequests = HttpRequests<'GET' | 'POST'>;

interface HttpRequests<Method extends string> {
	request<T>(method: Method, path: string, body?: unknown, signal?: AbortSignal): Promise<T>;
}
export interface Downloads {
	download(path: string): Promise<Blob>;
}
export interface AccessTokens {
	accessToken(): Promise<string | null>;
}
export interface LocalErrors {
	localError(key: string): ApiError;
}
export interface SessionTokens {
	readonly signedIn: boolean;
	adopt(session: SessionResponse): void;
	refresh(): Promise<boolean>;
	forget(): void;
}
