import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'vitest';
import { ApiClient } from '../src/lib/data/api-client.ts';
import { ApiError } from '../src/lib/data/api-error.ts';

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
	it('does not report a lost change when an offline read or download fails', async () => {
		const client = new ApiClient(
			'https://api.example.ch',
			() => 'de-CH',
			(key) => key,
		);
		globalThis.fetch = async () => {
			throw new TypeError('offline');
		};

		const readError = { code: 'offline', message: 'error.ws.offline_read' };
		await assert.rejects(client.request('GET', '/contracts'), readError);
		await assert.rejects(client.download('/contracts/document'), readError);
		await assert.rejects(client.request('POST', '/contracts'), { code: 'offline', message: 'error.ws.offline' });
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
			(error: ApiError) => error.code === 'internal' && error.message === '[error.internal]',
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
	await assert.rejects(pending, ApiError);
	assert.equal(requests, 1);
});
it('passes an upload cancellation to the API without reporting a connection failure', async () => {
	const client = new ApiClient(
		'https://api.example.ch',
		() => 'de-CH',
		(key) => key,
	);
	const controller = new AbortController();
	globalThis.fetch = async (_, options) => {
		assert.equal(options?.signal, controller.signal);
		controller.abort();
		throw controller.signal.reason;
	};
	await assert.rejects(client.request('PUT', '/parts/1', new Blob(['clip']), controller.signal), {
		name: 'AbortError',
	});
});

const future = new Date(Date.now() + 900_000).toISOString();
const issued = (accessToken: string, scopeKey = 'first') => ({ accessToken, scopeKey, expiresAt: future });
const sessionClient = () =>
	new ApiClient(
		'https://example.org',
		() => 'de-CH',
		(key) => key,
	);
it('uses the first rotation for a late unauthorized download and a concurrent write', async () => {
	const client = sessionClient();
	client.adopt(issued('old'));
	const original = deferred<Response>();
	let rotations = 0;
	const requests: string[] = [];
	globalThis.fetch = async (url, options) => {
		const token = new Headers(options?.headers).get('authorization');
		const path = new URL(String(url)).pathname;
		if (path === '/auth/refresh') {
			rotations++;
			return Response.json(issued('new'));
		}
		requests.push(path + ' ' + token);
		if (token === 'Bearer old') return path === '/download' ? original.promise : new Response(null, { status: 401 });
		return path === '/download' ? new Response('ok') : Response.json({ saved: true });
	};
	const late = client.download('/download');
	assert.deepEqual(await client.request('POST', '/write', { id: 'id' }), { saved: true });
	original.resolve(new Response(null, { status: 401 }));
	assert.equal(await (await late).text(), 'ok');
	assert.equal(rotations, 1);
	assert.deepEqual(requests, [
		'/download Bearer old',
		'/write Bearer old',
		'/write Bearer new',
		'/download Bearer new',
	]);
});
it('does not refresh or replay a cancelled 401', async () => {
	const client = sessionClient();
	client.adopt(issued('old'));
	const controller = new AbortController();
	let calls = 0;
	globalThis.fetch = async () => {
		calls++;
		controller.abort();
		return new Response(null, { status: 401 });
	};
	await assert.rejects(client.request('PUT', '/part', new Blob(['part']), controller.signal), { name: 'AbortError' });
	assert.equal(calls, 1);
});
it('never retries a change under a different login or workspace after renewal', async () => {
	const client = sessionClient();
	client.adopt(issued('old'));
	const requests: string[] = [];
	globalThis.fetch = async (url) => {
		const path = new URL(String(url)).pathname;
		requests.push(path);
		if (path === '/auth/refresh') return Response.json(issued('other', 'second'));
		return new Response(null, { status: 401 });
	};
	await assert.rejects(client.request('POST', '/write', {}), { code: 'unauthorized' });
	assert.equal(client.signedIn, false);
	assert.equal(await client.accessToken(), null);
	assert.deepEqual(requests, ['/write', '/auth/refresh']);
});
it('discards a completed response after its session expires', async () => {
	const client = sessionClient();
	client.adopt(issued('old'));
	const previous = deferred<Response>();
	globalThis.fetch = async (url) =>
		String(url).endsWith('/auth/refresh') ? new Response(null, { status: 401 }) : previous.promise;
	const pending = client.request('GET', '/reports');
	assert.equal(await client.refresh(), false);
	previous.resolve(Response.json({ data: 'late' }));
	await assert.rejects(pending, ApiError);
	assert.equal(client.signedIn, false);
});
it('does not restore a signed-out session from a late collaboration request', async () => {
	const client = sessionClient();
	client.adopt(issued('initial'));
	client.forget();
	let calls = 0;
	globalThis.fetch = async () => {
		calls++;
		return Response.json(issued('other', 'second'));
	};
	assert.equal(await client.accessToken(), null);
	assert.equal(calls, 0);
	// A fresh session can still be restored explicitly.
	assert.equal(await client.refresh(), true);
	assert.equal(await client.accessToken(), 'other');
});
