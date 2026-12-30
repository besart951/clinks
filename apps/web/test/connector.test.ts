import { WorkspaceTransition } from '../src/lib/data/workspace-transition.ts';
import assert from 'node:assert/strict';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AbstractPowerSyncDatabase } from '@powersync/web';
import type { TenantId, UserId } from '@clinks/domain/ids';
import { ApiClient } from '../src/lib/data/api-client.ts';
import { WorkspaceCache, emptySnapshot } from '../src/lib/data/database.ts';
import { ApiError } from '../src/lib/data/api-error.ts';
import { demoRowsFor } from '../src/lib/demo/seed.ts';
import { requestSignOut } from '../src/lib/features/shell/sign-out.ts';
import { RemoteTenantSession } from '../src/lib/session/tenant-session.ts';
import { RemoteAuthGateway } from '../src/lib/session/remote-auth.ts';
import { ApiConnector } from '../src/lib/sync/connector.ts';
import type { SyncEngine } from '../src/lib/sync/sync-engine.svelte.ts';

function oneTxDatabase() {
	let completeCalls = 0;
	let returned = false;
	const database = {
		async getNextCrudTransaction() {
			if (returned) return null;
			returned = true;
			return {
				crud: [{ op: 'PUT', table: 'contacts', id: 'id-1', opData: { first_name: 'Lea' } }],
				async complete() {
					completeCalls += 1;
				},
			};
		},
	} as unknown as AbstractPowerSyncDatabase;
	return { database, completed: () => completeCalls };
}

async function uploadWithError(error: unknown) {
	const rejected: string[] = [];
	const client = {
		request: vi.fn().mockRejectedValue(error),
	} as unknown as ApiClient;
	const { database, completed } = oneTxDatabase();

	const connector = new ApiConnector(client, 'http://sync.invalid', (message) => rejected.push(message));
	let thrown: unknown = null;
	try {
		await connector.uploadData(database);
	} catch (caught) {
		thrown = caught;
	}
	return { thrown, completeCalls: completed(), rejected };
}

/** A queue holding one local transaction of `size` ops, served the way PowerSync serves it. */
function bigTxDatabase(size: number) {
	let queue = Array.from({ length: size }, (_, i) => ({ op: 'PUT', table: 'contacts', id: 'id-' + i, opData: {} }));
	const database = {
		async getNextCrudTransaction() {
			if (!queue.length) return null;
			const crud = queue;
			return { crud, complete: async () => void (queue = []) };
		},
		async getCrudBatch(limit: number) {
			if (!queue.length) return null;
			const crud = queue.slice(0, limit);
			return { crud, complete: async () => void (queue = queue.slice(crud.length)) };
		},
	} as unknown as AbstractPowerSyncDatabase;
	return { database, left: () => queue.length };
}

describe('ApiConnector', () => {
	it('sends a transaction over the write limit in slices, confirming each', async () => {
		const sizes: number[] = [];
		const client = {
			request: vi.fn(async (_m: string, _p: string, body: { ops: unknown[] }) => void sizes.push(body.ops.length)),
		} as unknown as ApiClient;
		const { database, left } = bigTxDatabase(1203);
		await new ApiConnector(client, 'http://sync.invalid', () => {}).uploadData(database);
		assert.deepEqual(sizes, [500, 500, 203]);
		assert.equal(left(), 0);
	});

	it('keeps the unsent slices when a slice fails for a passing reason', async () => {
		let calls = 0;
		const client = {
			request: vi.fn(async () => {
				if (++calls === 2) throw new TypeError('offline');
			}),
		} as unknown as ApiClient;
		const { database, left } = bigTxDatabase(1203);
		await assert.rejects(new ApiConnector(client, 'http://sync.invalid', () => {}).uploadData(database));
		assert.equal(left(), 703);
	});

	it('uploads ops and completes the transaction on success', async () => {
		const calls: unknown[] = [];
		const client = {
			request: vi.fn(async (...args: unknown[]) => {
				calls.push(args);
				return { applied: 1 };
			}),
		} as unknown as ApiClient;
		const { database, completed } = oneTxDatabase();

		const connector = new ApiConnector(client, 'http://sync.invalid', () => {});
		await connector.uploadData(database);
		assert.equal(completed(), 1);
		assert.deepEqual(calls, [
			['POST', '/sync/write', { ops: [{ op: 'PUT', table: 'contacts', id: 'id-1', data: { first_name: 'Lea' } }] }],
		]);
	});

	for (const code of ['validation', 'forbidden', 'conflict', 'not_found'] as const) {
		it(`drops permanent ${code} error with notification`, async () => {
			const { thrown, completeCalls, rejected } = await uploadWithError(new ApiError(code, `err:${code}`));
			assert.equal(thrown, null);
			assert.equal(completeCalls, 1);
			assert.deepEqual(rejected, [`err:${code}`]);
		});
	}

	for (const code of ['unauthorized', 'rate_limited', 'locked', 'offline', 'internal'] as const) {
		it(`keeps local transaction queued on transient/auth ${code} error`, async () => {
			const error = new ApiError(code, `err:${code}`);
			const { thrown, completeCalls, rejected } = await uploadWithError(error);
			assert.equal(thrown, error);
			assert.equal(completeCalls, 0);
			assert.deepEqual(rejected, []);
		});
	}

	it('rethrows unexpected runtime errors without completing transaction', async () => {
		const error = new Error('boom');
		const { thrown, completeCalls, rejected } = await uploadWithError(error);
		assert.equal(thrown, error);
		assert.equal(completeCalls, 0);
		assert.deepEqual(rejected, []);
	});
});

describe('ApiClient error mapping', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	for (const [status, expectedCode] of [
		[401, 'unauthorized'],
		[403, 'forbidden'],
		[423, 'locked'],
		[429, 'rate_limited'],
	] as const) {
		it(`maps HTTP ${status} to ${expectedCode}`, async () => {
			vi.stubGlobal(
				'fetch',
				vi.fn().mockResolvedValue(
					new Response(JSON.stringify({ error: { code: 'e', message: 'msg' } }), {
						status,
						headers: { 'Content-Type': 'application/json' },
					}),
				),
			);
			const client = new ApiClient(
				'http://api.invalid',
				() => 'de-CH',
				(key) => key,
			);
			await assert.rejects(
				client.request('GET', '/me'),
				(error: ApiError) => error.code === expectedCode && error.message === 'msg',
			);
		});
	}

	it('handles non-standard JSON error payloads without throwing TypeError', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue(
				new Response(JSON.stringify({ message: 'Bad Gateway' }), {
					status: 502,
					statusText: 'Bad Gateway',
					headers: { 'Content-Type': 'application/json' },
				}),
			),
		);
		const client = new ApiClient(
			'http://api.invalid',
			() => 'de-CH',
			(key) => key,
		);
		await assert.rejects(
			client.request('GET', '/me'),
			(error: ApiError) => error.code === 'internal' && error.message === 'Bad Gateway',
		);
	});
});

describe('requestSignOut', () => {
	it('signs out immediately when no local writes are pending', async () => {
		const steps: string[] = [];
		const confirm = await requestSignOut(
			{
				t: (key) => key,
				notify: { error: vi.fn() },
				session: {
					scopeVersion: 1,
					signOut: async (approval) => {
						assert.deepEqual(approval, { version: 1, discard: 0 });
						steps.push('signOut');
					},
				},
			},
			async () => void steps.push('navigate'),
		);
		assert.equal(confirm, null);
		assert.deepEqual(steps, ['signOut', 'navigate']);
	});

	it('returns a destructive confirmation request when pending writes exist', async () => {
		const steps: string[] = [];
		const confirm = await requestSignOut(
			{
				t: (key, params) => `${key}:${params?.count ?? ''}`,
				notify: { error: vi.fn() },
				session: {
					scopeVersion: 1,
					signOut: async (approval) => {
						if (!approval?.discard) return { pending: 3 };
						assert.deepEqual(approval, { version: 1, discard: 3 });
						steps.push('signOut');
					},
				},
			},
			async () => void steps.push('navigate'),
		);
		assert.ok(confirm);
		assert.equal(confirm.destructive, true);
		assert.equal(confirm.description, 'ui.ws.sync.confirm_discard:3');
		assert.deepEqual(steps, []);
		await confirm.onConfirm();
		assert.deepEqual(steps, ['signOut', 'navigate']);
	});
	it('does not navigate after a confirmation that no longer covers the queue', async () => {
		const navigate = vi.fn(async () => {});
		const error = vi.fn();
		const signOut = vi.fn().mockResolvedValueOnce({ pending: 1 }).mockResolvedValueOnce({ pending: 2 });
		const confirm = await requestSignOut(
			{ t: (key) => key, notify: { error }, session: { scopeVersion: 12, signOut } },
			navigate,
		);
		await confirm?.onConfirm();
		assert.deepEqual(error.mock.calls, [['error.ws.sync.pending_upload']]);
		assert.equal(navigate.mock.calls.length, 0);
	});
});

describe('RemoteAuthGateway tenant switch & creation safety', () => {
	function gatewaySetup(pending = 0) {
		const syncCalls: string[] = [];
		let pendingWrites = pending;
		const client = {
			localError: (key: string) => new ApiError('validation', key),
			request: vi.fn(async (_method: string, path: string) => {
				if (path === '/me') return { user: { id: 'member' }, tenantId: null, tenants: [], roles: [], memberships: [] };
				if (path === '/tenants') return { tenantId: 'tenant-new' as TenantId };
				return { accessToken: 'tok', expiresAt: new Date(Date.now() + 60_000).toISOString() };
			}),
			adopt: vi.fn(),
			forget: vi.fn(),
		} as unknown as ApiClient;
		const cache = new WorkspaceCache({ storage: null, seed: emptySnapshot, localize: (k) => k });
		const sync = {
			pendingCount: async () => pendingWrites,
			clear: async () => void syncCalls.push('clear'),
			connect: async () => void syncCalls.push('connect'),
			reconnect: async () => void syncCalls.push('reconnect'),
			updateScope: async () => {},
			insert: async () => {},
			reportImportError: vi.fn(),
		} satisfies Pick<
			SyncEngine,
			'clear' | 'connect' | 'reconnect' | 'updateScope' | 'insert' | 'pendingCount' | 'reportImportError'
		>;
		const prefs = {
			read: <T>(_k: string, d: T) => d,
			write: () => {},
			remove: () => {},
		};
		const tenants = new RemoteTenantSession(
			client,
			cache,
			sync,
			() => cache,
			new WorkspaceTransition(() => client.localError('unavailable')),
		);
		const gateway = new RemoteAuthGateway(client, tenants, prefs);
		return {
			gateway,
			client,
			syncCalls,
			setPending: (value: number) => {
				pendingWrites = value;
			},
		};
	}

	it('retains the browser session and its cookie until the queue is confirmed', async () => {
		const { gateway, client, syncCalls } = gatewaySetup(2);
		assert.deepEqual(await gateway.signOut(0), { pending: 2 });
		assert.deepEqual(syncCalls, []);
		assert.equal(vi.mocked(client.request).mock.calls.length, 0);
		assert.equal(vi.mocked(client.forget).mock.calls.length, 0);
		await gateway.signOut(2);
		assert.deepEqual(syncCalls, ['clear']);
		assert.deepEqual(vi.mocked(client.request).mock.calls, [['POST', '/auth/sign-out', {}]]);
		assert.equal(vi.mocked(client.forget).mock.calls.length, 1);
	});
	it.each(['code', 'phone'] as const)(
		'closes the refresh cookie from a cancelled %s response before loading the account',
		async (method) => {
			const { gateway, client, syncCalls } = gatewaySetup();
			const request = vi.mocked(client.request);
			request.mockResolvedValueOnce({
				status: 'two_factor',
				challengeId: 'challenge',
				phone: { number: '12', secret: 'stub' },
			});
			await gateway.signIn('test@example.ch', 'pw');
			const accepted = Promise.withResolvers<unknown>();
			request.mockReturnValueOnce(accepted.promise);
			const pending = method === 'code' ? gateway.confirmTwoFactor('test') : gateway.pollPhone();
			gateway.cancelPhone();
			const session = { accessToken: 'test', expiresAt: '2030-01-01T12:00:00Z' };
			accepted.resolve(method === 'code' ? session : { status: 'authenticated', session });
			expect(await pending).toBe(method === 'code' ? null : 'denied');
			expect(request).toHaveBeenLastCalledWith('POST', '/auth/sign-out', {});
			expect(client.adopt).not.toHaveBeenCalled();
			expect(client.forget).toHaveBeenCalledOnce();
			expect(syncCalls).toEqual([]);
		},
	);

	it('clears and reconnects SQLite when switching to a different tenant with 0 pending writes', async () => {
		const { gateway, syncCalls } = gatewaySetup(0);
		await gateway.switchTenant('tenant-a' as TenantId);
		assert.deepEqual(syncCalls, ['reconnect']);
		syncCalls.length = 0;
		await gateway.switchTenant('tenant-b' as TenantId);
		assert.deepEqual(syncCalls, ['clear', 'connect']);
	});

	it('keeps the pending queue bound to its offline tenant even before refresh succeeds', async () => {
		const { gateway, client, syncCalls } = gatewaySetup(1);
		client.refresh = vi.fn().mockRejectedValue(new ApiError('validation', 'offline'));
		await assert.rejects(
			gateway.resume({
				userId: 'offline-user' as UserId,
				tenantId: 'tenant-a' as TenantId,
				impersonatorId: null,
				verified: true,
			}),
			/offline/,
		);
		await assert.rejects(gateway.switchTenant('tenant-b' as TenantId), /switch_pending/);
		assert.deepEqual(syncCalls, []);
		assert.equal(vi.mocked(client.request).mock.calls.length, 0);
	});

	it('does not reassign pending SQLite writes when the account loses its tenant', async () => {
		const { gateway, client, syncCalls, setPending } = gatewaySetup();
		await gateway.switchTenant('tenant-a' as TenantId);
		setPending(1);
		await gateway.refreshAccount();
		await assert.rejects(gateway.switchTenant('tenant-b' as TenantId), /switch_pending/);
		assert.equal(vi.mocked(client.request).mock.calls.length, 2);
		assert.deepEqual(syncCalls, ['reconnect']);
		setPending(0);
		await gateway.switchTenant('tenant-b' as TenantId);
		assert.deepEqual(syncCalls, ['reconnect', 'clear', 'connect']);
	});

	it('blocks switching tenants when local writes are pending', async () => {
		const { gateway, client, syncCalls, setPending } = gatewaySetup(0);
		await gateway.switchTenant('tenant-a' as TenantId);
		syncCalls.length = 0;
		setPending(2);
		await assert.rejects(
			gateway.switchTenant('tenant-b' as TenantId),
			(error: ApiError) => error.message === 'error.ws.sync.switch_pending',
		);
		assert.equal((client.request as ReturnType<typeof vi.fn>).mock.calls.length, 1);
		assert.deepEqual(syncCalls, []);
	});

	it('blocks creating a new tenant before POST /tenants when current tenant has pending writes', async () => {
		const { gateway, client, setPending } = gatewaySetup(0);
		await gateway.switchTenant('tenant-a' as TenantId);
		setPending(1);
		await assert.rejects(
			gateway.createTenant(
				{ companyName: 'Zweite Praxis', industry: 'services', modules: ['contacts'], demoData: false, invites: [] },
				async (tenantId) => demoRowsFor(tenantId),
			),
			(error: ApiError) => error.message === 'error.ws.sync.switch_pending',
		);
		assert.equal((client.request as ReturnType<typeof vi.fn>).mock.calls.length, 1);
	});
});
