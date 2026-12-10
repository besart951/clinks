import type { ClientErrorGroup, ClientErrorReport } from '@clinks/contracts/client-errors';
import { ApiError } from './api-error.ts';
import type { ApiClient } from './api-client.ts';

export type { ClientErrorGroup };

/**
 * The app's error log: unhandled errors are reported so the operator learns of a fault before a customer calls.
 * Reporting never waits, fails or shows anything; `list` is for the platform backoffice.
 */
export interface ErrorLog {
	report(error: unknown): void;
	list(): Promise<ClientErrorGroup[]>;
}

/** Where the app was, without what identifies a record: ids and tokens in the route become placeholders. */
export function routePattern(hash: string): string {
	const path = hash.replace(/^#/u, '').split('?')[0];
	return path
		.split('/')
		.map((part) =>
			/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(part)
				? ':id'
				: part.length > 24
					? ':token'
					: part,
		)
		.join('/');
}

/**
 * What is reported of an error: its name, message and stack, and the route. Nothing of the person, the workspace or
 * what was typed. An `ApiError` is an answer the app shows to the person (offline, refused, invalid), not a fault.
 */
export function describeError(error: unknown, hash: string, version: string): ClientErrorReport | null {
	if (error instanceof ApiError || error === null || error === undefined) return null;
	const fault = error instanceof Error ? error : null;
	const message = fault ? `${fault.name}: ${fault.message}` : String(error);
	if (!message.trim()) return null;
	return {
		message: message.slice(0, 2_000),
		stack: (fault?.stack ?? '').slice(0, 20_000),
		path: routePattern(hash).slice(0, 500),
		version,
	};
}

/** At most this many reports per start of the app: a fault in a loop must not flood the log. */
const perStart = 20;

/**
 * Describes each fault once per start of the app and hands it to `send`, which may fail without consequence.
 * Shared by both backends, so the demo reports exactly what the API would receive.
 */
export function errorReporter(send: (report: ClientErrorReport) => Promise<unknown>, version: string) {
	const seen = new Set<string>();
	return (error: unknown) => {
		const report = describeError(error, globalThis.location?.hash ?? '', version);
		if (!report || seen.has(report.message) || seen.size >= perStart) return;
		seen.add(report.message);
		void send(report).catch(() => undefined);
	};
}

export function remoteErrorLog(api: ApiClient, version: string): ErrorLog {
	return {
		report: errorReporter((report) => api.request('POST', '/client-errors', report), version),
		list: () => api.request('GET', '/platform/client-errors'),
	};
}
