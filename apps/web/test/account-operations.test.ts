import { describe, expect, it, vi } from 'vitest';
import { newId, type UserId } from '@clinks/domain/ids';
import type { AccountOperations } from '../src/lib/data/account.ts';
import { remoteAccount } from '../src/lib/data/account/remote.ts';
import { demoAccount } from '../src/lib/demo/account/operations.ts';
import { mockDatabase } from '../src/lib/demo/database.ts';
import { createSeed } from '../src/lib/demo/seed.ts';

function setup(mode: 'remote' | 'demo', reply: (path: string) => unknown = () => undefined) {
	const db = mockDatabase({
		storage: null,
		localize: (key) => key,
		seed: () => createSeed(new Date('2026-11-21T10:00:00Z')),
		conditions: () => ({ minLatency: 0, maxLatency: 0, offline: false, failureRate: 0 }),
		sleep: async () => {},
	});
	const user = db.table('users').find((row) => row.email === 'besi@stille.ch')!;
	const tenant = db.table('tenants').find((row) => row.name === 'Stille Physio')!;
	const caller = { userId: () => user.id, tenantId: () => tenant.id, localize: (key: string) => key };
	const refreshAccount = vi.fn(async () => {});
	const requests: string[] = [];
	const client = {
		async request<T>(method: string, path: string): Promise<T> {
			requests.push(method + ' ' + path);
			return reply(path) as T;
		},
	};
	const account: AccountOperations =
		mode === 'remote' ? remoteAccount({ db, caller, client, refreshAccount }) : demoAccount(db, caller);
	return { db, account, requests, refreshAccount, user, tenant };
}

describe.each(['remote', 'demo'] as const)('%s account operations', (mode) => {
	it('uses the active memberships for a snapshot and rejects unknown accounts', async () => {
		const { account, user, tenant } = setup(mode);
		const snapshot = await account.snapshotFor(user.id);
		expect(snapshot.user.id).toBe(user.id);
		expect(snapshot.tenants.some((row) => row.id === tenant.id)).toBe(true);
		expect(snapshot.memberships.every((row) => row.userId === user.id && row.status === 'active')).toBe(true);
		await expect(account.snapshotFor(newId<UserId>())).rejects.toMatchObject({ code: 'unauthorized' });
	});
	it('advertises only the supported billing, deletion and platform operations', () => {
		const { account } = setup(mode);
		expect(account.billing.kind).toBe(mode === 'remote' ? 'hosted' : 'in_app');
		expect(account.deleteAccount === null).toBe(mode === 'remote');
		expect(account.platform === null).toBe(mode === 'remote');
	});
	it('exposes a confirmed second factor immediately in the account cache', async () => {
		const { account, user, requests, refreshAccount } = setup(mode, () => ({ recoveryCodes: ['first', 'second'] }));
		const codes = await account.setTwoFactor({ enabled: true, code: '123456', password: '' });
		expect(codes).toEqual(mode === 'remote' ? ['first', 'second'] : []);
		expect((await account.snapshotFor(user.id)).user.twoFactorEnabled).toBe(true);
		expect(requests).toEqual(mode === 'remote' ? ['POST /me/two-factor/enable'] : []);
		expect(refreshAccount).not.toHaveBeenCalled();
	});
});

it('orders the current device first without altering the response shared with other consumers', async () => {
	const result = Object.freeze([
		{ id: newId(), current: false },
		{ id: newId(), current: true },
	]);
	const { account, requests } = setup('remote', () => result);
	const sessions = await account.sessions();
	expect(sessions.map((row) => row.id)).toEqual([result[1].id, result[0].id]);
	expect(requests).toEqual(['GET /me/sessions']);
});

it('a role reset refreshes the role and account before publishing the table change', async () => {
	const roleId = newId<import('@clinks/domain/ids').RoleId>();
	const { db, account, requests, refreshAccount } = setup('remote', (path) =>
		path === '/tenant/team' ? { roles: [{ id: roleId }], people: [] } : [],
	);
	const emitted = vi.fn();
	db.on(emitted);
	const role = await account.resetRole(roleId);
	expect(role.id).toBe(roleId);
	expect(requests).toEqual(['POST /tenant/roles/' + roleId + '/reset', 'GET /tenant/team', 'GET /tenant/invitations']);
	expect(emitted).toHaveBeenCalledWith('roles');
	expect(refreshAccount.mock.invocationCallOrder[0]).toBeLessThan(emitted.mock.invocationCallOrder[0]);
});
