import { expect, it, vi } from 'vitest';
import type { TenantId } from '@clinks/domain/ids';
import { ApiClient } from '../src/lib/data/api-client.ts';
import { emptySnapshot, WorkspaceCache } from '../src/lib/data/database.ts';
import { workspaceRequests } from '../src/lib/data/http/workspace.ts';
import { WorkspaceTransition } from '../src/lib/data/workspace-transition.ts';
import { RemoteTenantSession } from '../src/lib/session/tenant-session.ts';
import { workspaceStore } from '../src/lib/sync/workspace-store.ts';
import { syncedStore } from './support/synced-store.ts';

const tenantA = 'tenant-a' as TenantId;
const tenantB = 'tenant-b' as TenantId;

async function scenario() {
	const localize = (key: string) => key;
	const token = { accessToken: 'access-token', expiresAt: new Date(Date.now() + 200000).toISOString() };
	const send = vi.fn(async () => Response.json(token));
	const client = new ApiClient('https://example.org', () => 'de-CH', localize, send);
	const cache = new WorkspaceCache({ localize, storage: null, seed: emptySnapshot });
	let pending = 0;
	const sync = {
		clear: vi.fn(async () => {}),
		pendingCount: vi.fn(async () => pending),
		connect: vi.fn(async () => {}),
		reconnect: vi.fn(async () => {}),
		updateScope: vi.fn(async () => {}),
		insert: vi.fn(async () => {}),
		reportImportError: vi.fn(),
	};
	const transition = new WorkspaceTransition(() => client.localError('error.ws.unavailable'));
	const tenants = new RemoteTenantSession(client, cache, sync, () => cache, transition);
	const sql = workspaceStore(syncedStore(), transition);
	const api = workspaceRequests(client, transition);
	await tenants.switchTenant(tenantA);
	send.mockClear();
	return { sync, tenants, sql, send, api, token, queue: () => pending++ };
}

it('counts pending changes after an accepted transaction commits before switching', async () => {
	const { sql, tenants, send, queue, sync } = await scenario();
	const gate = Promise.withResolvers<void>();
	const writing = Promise.withResolvers<void>();
	const db = await sql.database();
	const save = db.writeTransaction(async (tx) => {
		await tx.execute("INSERT INTO tasks (id,title) VALUES ('new','save')");
		writing.resolve();
		await gate.promise;
		queue();
	});
	await writing.promise;
	const switchResult = tenants.switchTenant(tenantB);
	gate.resolve();
	await save;
	await expect(switchResult).rejects.toThrow('switch_pending');
	expect(send).not.toHaveBeenCalled();
	expect(sync.clear).not.toHaveBeenCalled();
	const after = await sql.database();
	expect(await after.readTransaction((tx) => tx.getOptional("SELECT title FROM tasks WHERE id='new'"))).toEqual({
		title: 'save',
	});
});

it('never starts a local or HTTP change mid-switch and invalidates earlier handles', async () => {
	const { sql, tenants, api, token, send } = await scenario();
	const ready = Promise.withResolvers<void>();
	const resume = Promise.withResolvers<void>();
	const db = await sql.database();
	send.mockImplementationOnce(async () => {
		ready.resolve();
		await resume.promise;
		return Response.json(token);
	});
	const switching = tenants.switchTenant(tenantB);
	await ready.promise;
	const invoked = vi.fn(async () => {});
	const results = await Promise.allSettled([
		db.writeTransaction(invoked),
		sql.database(),
		api.request('POST', '/workspace/operation'),
	]);
	resume.resolve();
	await switching;
	expect(results.map((item) => item.status)).toEqual(['rejected', 'rejected', 'rejected']);
	expect(invoked).not.toHaveBeenCalled();
	expect(send).toHaveBeenCalledTimes(1);
	await expect(db.writeTransaction(invoked)).rejects.toThrow('unavailable');
	await (await sql.database()).writeTransaction(invoked);
	expect(invoked).toHaveBeenCalledTimes(1);
});

it('stays closed after a failed local disconnect and opens after a successful retry', async () => {
	const { sql, tenants, sync, api } = await scenario();
	sync.clear.mockRejectedValueOnce(new Error('busy'));
	await expect(tenants.switchTenant(tenantB)).rejects.toThrow('busy');
	await expect(sql.database()).rejects.toThrow('unavailable');
	await expect(api.request('POST', '/workspace/operation')).rejects.toThrow('unavailable');
	// An unsuccessful attempt to sign out cannot repair a partially switched workspace.
	sync.pendingCount.mockRejectedValueOnce(new Error('cannot read'));
	expect(
		await tenants.signOut(async () => {
			throw new Error('no consent');
		}, 0),
	).toEqual({ unavailable: true });
	await expect(sql.database()).rejects.toThrow('unavailable');
	await tenants.switchTenant(tenantB);
	await expect(sql.database()).resolves.toBeDefined();
});

it('allows the old tenant again if the server refused the switch', async () => {
	const { sql, tenants, sync, send, api } = await scenario();
	send.mockRejectedValueOnce(new Error('offline'));
	await expect(tenants.switchTenant(tenantB)).rejects.toThrow('offline');
	expect(sync.clear).not.toHaveBeenCalled();
	await expect(sql.database()).resolves.toBeDefined();
	await expect(api.request('GET', '/workspace/test')).resolves.toBeDefined();
});

it('defers sign-out until the transaction settles and the user confirms the current count', async () => {
	const { sql, tenants, queue, sync } = await scenario();
	const finish = Promise.withResolvers<void>();
	const started = Promise.withResolvers<void>();
	const db = await sql.database();
	const commit = db.writeTransaction(async (tx) => {
		await tx.execute("INSERT INTO tasks (id,title) VALUES ('t','Late')");
		started.resolve();
		await finish.promise;
		queue();
	});
	await started.promise;
	const revoke = vi.fn(async () => {});
	const signOut = tenants.signOut(revoke, 0);
	finish.resolve();
	await commit;
	expect(await signOut).toEqual({ pending: 1 });
	expect(revoke).not.toHaveBeenCalled();
	expect(sync.clear).not.toHaveBeenCalled();
	queue();
	expect(await tenants.signOut(revoke, 1)).toEqual({ pending: 2 });
	expect(revoke).not.toHaveBeenCalled();
	expect(sync.clear).not.toHaveBeenCalled();
	await tenants.signOut(revoke, 2);
	expect(revoke).toHaveBeenCalledOnce();
	expect(sync.clear).toHaveBeenCalledOnce();
});

it('keeps the session if SQLite cannot count and still permits forced sign-out', async () => {
	const { tenants, sync } = await scenario();
	const revoke = vi.fn(async () => {});
	sync.pendingCount.mockRejectedValueOnce(new Error('sqlite'));
	expect(await tenants.signOut(revoke, 0)).toEqual({ unavailable: true });
	expect(revoke).not.toHaveBeenCalled();
	expect(sync.clear).not.toHaveBeenCalled();
	await tenants.signOut(revoke);
	expect(revoke).toHaveBeenCalledOnce();
	expect(sync.clear).toHaveBeenCalledOnce();
});
