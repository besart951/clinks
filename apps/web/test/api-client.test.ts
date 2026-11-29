import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'vitest';
import { ApiClient } from '../src/lib/data/api-client.ts';
import { MockApiError } from '../src/lib/data/database.ts';

const originalFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = originalFetch;
});

function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (reason?: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

describe('ApiClient', () => {
	it('ignores stale refresh completions after forget() or adopt()', async () => {
		const gate = deferred<Response>();
		globalThis.fetch = () => gate.promise;

		const client = new ApiClient(
			'https://api.example.ch',
			() => 'de-CH',
			(key) => `[${key}]`,
		);
		client.adopt({
			accessToken: 'initial-token',
			expiresAt: new Date(Date.now() + 10_000).toISOString(),
		});

		const refreshing = client.refresh();
		client.forget();

		gate.resolve(
			new Response(
				JSON.stringify({
					accessToken: 'stale-refreshed-token',
					expiresAt: new Date(Date.now() + 900_000).toISOString(),
				}),
				{ status: 200, headers: { 'Content-Type': 'application/json' } },
			),
		);

		assert.equal(await refreshing, false);
		assert.equal(client.signedIn, false);

		// Also verify adopt() supersedes an older in-flight refresh.
		const gate2 = deferred<Response>();
		globalThis.fetch = () => gate2.promise;
		const refreshing2 = client.refresh();
		client.adopt({
			accessToken: 'new-tenant-token',
			expiresAt: new Date(Date.now() + 900_000).toISOString(),
		});
		gate2.resolve(
			new Response(
				JSON.stringify({
					accessToken: 'old-tenant-token',
					expiresAt: new Date(Date.now() + 900_000).toISOString(),
				}),
				{ status: 200, headers: { 'Content-Type': 'application/json' } },
			),
		);
		assert.equal(await refreshing2, false);
		assert.equal(await client.accessToken(), 'new-tenant-token');
	});

	it('keeps the current access token on transient 5xx during proactive refresh', async () => {
		globalThis.fetch = async () => new Response('Bad Gateway', { status: 502, statusText: '' });
		const client = new ApiClient(
			'https://api.example.ch',
			() => 'de-CH',
			(key) => `[${key}]`,
		);
		client.adopt({
			accessToken: 'still-valid-token',
			expiresAt: new Date(Date.now() + 30_000).toISOString(),
		});

		await assert.rejects(
			client.accessToken(),
			(error: MockApiError) => error.code === 'internal' && error.message === '[error.internal]',
		);
		assert.equal(client.signedIn, true);
	});
});
