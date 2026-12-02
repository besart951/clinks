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
	it('sends signing capabilities without employee cookies, bearer credentials or a refresh', async () => {
		const client = new ApiClient(
			'https://api.example.ch',
			() => 'de-CH',
			(key) => key,
		);
		client.adopt({ accessToken: 'employee-fixture', expiresAt: new Date(Date.now() + 900_000).toISOString() });
		const requests: string[] = [];
		globalThis.fetch = async (url, init) => {
			requests.push(String(url));
			assert.equal(init?.credentials, 'omit');
			assert.equal(init?.cache, 'no-store');
			assert.equal(new Headers(init?.headers).get('Authorization'), null);
			return new Response('{}', { status: 401 });
		};
		await assert.rejects(
			() => client.publicPost('/public/contracts/sign/test/submit', { token: 'test' }),
			MockApiError,
		);
		assert.deepEqual(requests, ['https://api.example.ch/public/contracts/sign/test/submit']);
		assert.equal(client.signedIn, true);
	});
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

it('ignores a refresh whose response body finishes after sign-out', async () => {
	const body = deferred<{ accessToken: string; expiresAt: string }>();
	const reading = deferred<void>();
	const response = new Response(null);
	response.json = () => {
		reading.resolve();
		return body.promise;
	};
	globalThis.fetch = async () => response;
	const client = new ApiClient(
		'https://example.org',
		() => 'de-CH',
		(key) => key,
	);
	const refresh = client.refresh();
	await reading.promise;
	client.forget();
	body.resolve({ accessToken: 'old', expiresAt: '2050-01-01T00:00:00Z' });
	assert.equal(await refresh, false);
	assert.equal(client.signedIn, false);
});

it('does not retry a pending write in a different tenant', async () => {
	const first = deferred<Response>();
	let requests = 0;
	globalThis.fetch = async () => {
		requests++;
		return first.promise;
	};
	const client = new ApiClient(
		'https://example.org',
		() => 'de-CH',
		(key) => key,
	);
	const expiresAt = new Date(Date.now() + 600000).toISOString();
	client.adopt({ accessToken: 'old', expiresAt });
	const pending = client.request('POST', '/tenant/settings', {});
	client.adopt({ accessToken: 'new', expiresAt });
	first.resolve(new Response(null, { status: 401 }));
	await assert.rejects(pending, MockApiError);
	assert.equal(requests, 1);
});
