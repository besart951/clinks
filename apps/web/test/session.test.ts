import { newId, type UserId } from '@clinks/domain/ids';
import { expect, it, vi } from 'vitest';
import { ApiError } from '../src/lib/data/api-error.ts';
import { sessionScope } from '../src/lib/data/session-scope.ts';
import { MockAuthGateway } from '../src/lib/demo/account/auth-gateway.ts';
import { demoPassword } from '../src/lib/demo/seed.ts';
import type { SessionGateway } from '../src/lib/session/auth-gateway.ts';
import { Session } from '../src/lib/session/session.svelte.ts';
import { localize, setup } from './support/demo.ts';

const sessionKey = 'clinks.workspace.session';
const email = 'besi@stille.ch';

async function signedIn() {
	const { account, storage } = setup();
	const gateway: SessionGateway = new MockAuthGateway(account, localize);
	const secure = {
		read: (key: string) => storage.getItem(key),
		write: (key: string, value: string) => storage.setItem(key, value),
		remove: (key: string) => storage.removeItem(key),
	};
	const session = new Session(account, gateway, secure);
	await session.signIn(email, demoPassword);
	const other = session.memberships.find((member) => member.tenantId !== session.tenantId)!.tenantId;
	return { account, session, secure, gateway, other };
}

async function pendingRefresh() {
	const context = await signedIn();
	const { session, account } = context;
	const snapshot = await account.snapshotFor(session.user!.id);
	const started = Promise.withResolvers<void>();
	const release = Promise.withResolvers<void>();
	vi.spyOn(account, 'snapshotFor').mockImplementationOnce(async () => {
		started.resolve();
		await release.promise;
		return snapshot;
	});
	const refreshing = session.refresh();
	await started.promise;
	return {
		...context,
		async finish() {
			release.resolve();
			await refreshing;
		},
	};
}

it('cannot repopulate a signed-out account from a delayed refresh', async () => {
	const { session, secure, finish } = await pendingRefresh();
	await session.signOut();
	await finish();
	expect(session.user).toBeNull();
	expect(session.tenantId).toBeNull();
	expect(secure.read(sessionKey)).toBeNull();
	expect(secure.read(sessionKey + '.cache')).toBeNull();
});

it('ignores a snapshot requested before selecting another tenant', async () => {
	const { session, gateway, other, finish } = await pendingRefresh();
	const select = vi.spyOn(gateway, 'switchTenant');
	await session.switchTenant(other);
	await finish();
	expect(session.tenantId).toBe(other);
	expect(select.mock.calls).toEqual([[other]]);
});

it('invalidates a download even if the user switches away and back again', async () => {
	const { session, other } = await signedIn();
	const source = { session, t: localize };
	const scope = sessionScope(source);
	await session.refresh();
	expect(scope.active()).toBe(true);
	await session.switchTenant(other);
	await session.switchTenant(scope.tenantId);
	expect(scope.active()).toBe(false);
});

it.each(['forbidden', 'unauthorized', 'locked', 'not_found', 'offline', 'internal'] as const)(
	'uses the cached account only for transient failures (%s)',
	async (code) => {
		const { account, gateway, secure } = await signedIn();
		vi.spyOn(gateway, 'resume').mockRejectedValueOnce(new ApiError(code, 'unavailable'));
		const restored = new Session(account, gateway, secure);
		await restored.restore();
		const transient = code === 'offline' || code === 'internal';
		expect(restored.status).toBe(transient ? 'authenticated' : 'anonymous');
		expect(!!secure.read(sessionKey)).toBe(transient);
	},
);

it('serializes tenant transitions and lets a failed selection be retried', async () => {
	const { session, gateway, other } = await signedIn();
	const original = session.tenantId!;
	const started = Promise.withResolvers<void>();
	const finish = Promise.withResolvers<void>();
	const select = vi.spyOn(gateway, 'switchTenant').mockImplementationOnce(async () => {
		started.resolve();
		await finish.promise;
	});
	const one = session.switchTenant(other);
	await started.promise;
	const two = session.switchTenant(original);
	finish.resolve();
	await Promise.all([one, two]);
	expect(select.mock.calls).toEqual([[other], [original]]);
	expect(session.tenantId).toBe(original);
	select.mockRejectedValueOnce(new Error('pending changes'));
	await expect(session.switchTenant(other)).rejects.toThrow('pending changes');
	expect(session.tenantId).toBe(original);
	await session.switchTenant(other);
	expect(session.tenantId).toBe(other);
});
it('treats a malformed offline projection as a missing account', async () => {
	const { account, gateway, secure } = await signedIn();
	secure.write(sessionKey + '.cache', '{"memberships":[null]}');
	vi.spyOn(gateway, 'resume').mockRejectedValueOnce(new ApiError('offline', 'offline'));
	const restored = new Session(account, gateway, secure);
	await restored.restore();
	expect(restored.status).toBe('anonymous');
	expect(restored.tenantId).toBeNull();
});

it.each(['code', 'phone'] as const)(
	'does not reopen a cancelled two-factor challenge after a late %s response',
	async (method) => {
		const { session, secure, gateway } = await signedIn();
		const id = session.user!.id;
		await session.signOut();
		vi.spyOn(gateway, 'signIn').mockResolvedValueOnce({ status: 'two_factor' });
		await session.signIn(email, demoPassword);
		const approved = Promise.withResolvers<typeof id>();
		const started = Promise.withResolvers<void>();
		const respond = () => {
			started.resolve();
			return approved.promise;
		};
		gateway.confirmTwoFactor = respond;
		gateway.pollPhone = respond;
		const close = vi.spyOn(gateway, 'signOut');
		const pending = method === 'code' ? session.confirmTwoFactor('test') : session.pollPhone();
		await started.promise;
		session.cancelTwoFactor();
		approved.resolve(id);
		await pending;
		expect(session.status).toBe('anonymous');
		expect(session.user).toBeNull();
		expect(secure.read(sessionKey)).toBeNull();
		expect(close).toHaveBeenCalledOnce();
	},
);

it('does not restore an unrelated offline account if the active login has changed', async () => {
	const { account, secure, gateway } = await signedIn();
	const replacement = { id: newId<UserId>() };
	vi.spyOn(gateway, 'resume').mockResolvedValueOnce({ userId: replacement.id, verified: true });
	vi.spyOn(account, 'snapshotFor').mockRejectedValueOnce(new ApiError('offline', 'offline'));
	const restored = new Session(account, gateway, secure);
	await restored.restore();
	expect(restored.status).toBe('anonymous');
	expect(restored.user).toBeNull();
});

it('does not apply a cached role from another tenant after going offline', async () => {
	const { account, gateway, secure, session, other } = await signedIn();
	const cacheKey = sessionKey + '.cache';
	const snapshot = await account.snapshotFor(session.user!.id);
	const membership = snapshot.memberships.find((row) => row.tenantId === session.tenantId)!;
	membership.roleId = snapshot.roles.find((row) => row.tenantId === other && row.kind === 'administrator')!.id;
	secure.write(cacheKey, JSON.stringify(snapshot));
	vi.spyOn(gateway, 'resume').mockRejectedValueOnce(new ApiError('offline', 'offline'));
	const restored = new Session(account, gateway, secure);
	await restored.restore();
	expect(restored.role).toBeNull();
	expect(restored.can('settings.manage')).toBe(false);
});

it('keeps a refused sign-out usable and ignores a discard confirmation from another tenant', async () => {
	const { session, gateway, other, secure } = await signedIn();
	const version = session.scopeVersion;
	const signOut = vi.spyOn(gateway, 'signOut').mockResolvedValueOnce({ pending: 2 });
	expect(await session.signOut({ version, discard: 0 })).toEqual({ pending: 2 });
	expect(session.status).toBe('authenticated');
	expect(secure.read(sessionKey)).not.toBeNull();
	await session.switchTenant(other);
	expect(await session.signOut({ version, discard: 2 })).toEqual({ unavailable: true });
	expect(signOut).toHaveBeenCalledTimes(1);
	expect(session.tenantId).toBe(other);
});
