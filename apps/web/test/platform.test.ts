import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import {
	StoragePreferences,
	StorageSecrets,
	removePreferencePrefixes,
	type KeyValueStorage,
} from '../src/lib/platform/web-storage.ts';
import { rememberSection, sectionOpen } from '../src/lib/components/kit/section-memory.ts';
import { clearDocumentPreferences } from '../src/lib/features/documents/preferences.ts';
import { Session } from '../src/lib/session/session.svelte.ts';
import type { TenantId, UserId } from '@clinks/domain/ids';

function memoryStorage(): KeyValueStorage & { items: Map<string, string> } {
	const items = new Map<string, string>();
	return {
		items,
		getItem: (key) => items.get(key) ?? null,
		setItem: (key, value) => void items.set(key, value),
		removeItem: (key) => void items.delete(key),
	};
}

const brokenStorage: KeyValueStorage = {
	getItem: () => {
		throw new Error('SecurityError');
	},
	setItem: () => {
		throw new Error('QuotaExceededError');
	},
	removeItem: () => {
		throw new Error('SecurityError');
	},
};

describe('web platform storage', () => {
	it('round-trips JSON preferences and falls back on missing or corrupt values', () => {
		const storage = memoryStorage();
		const preferences = new StoragePreferences(storage);
		assert.equal(preferences.read('theme', 'system'), 'system');
		preferences.write('theme', 'dark');
		assert.equal(preferences.read('theme', 'system'), 'dark');
		storage.items.set('broken', '{not json');
		assert.deepEqual(preferences.read('broken', { a: 1 }), { a: 1 });
		preferences.remove('theme');
		assert.equal(storage.items.has('theme'), false);
	});

	it('removes every matching account preference and preserves unrelated keys', () => {
		const keys = ['theme', 'clinks.checkout.t1', 'clinks.checkout.t2', 'planner.taskWindow.u1'];
		removePreferencePrefixes(
			{
				get length() {
					return keys.length;
				},
				key: (index) => keys[index] ?? null,
				removeItem: (key) => {
					keys.splice(keys.indexOf(key), 1);
				},
			},
			['clinks.checkout.', 'planner.taskWindow.'],
		);
		assert.deepEqual(keys, ['theme']);
	});

	it('never throws when storage is unavailable or full', () => {
		const preferences = new StoragePreferences(brokenStorage);
		const secrets = new StorageSecrets(brokenStorage);
		assert.equal(preferences.read('x', 7), 7);
		assert.doesNotThrow(() => preferences.write('x', 1));
		assert.equal(secrets.read('token'), null);
		assert.doesNotThrow(() => secrets.write('token', 'abc'));
		assert.equal(new StoragePreferences(null).read('x', 'fallback'), 'fallback');
	});

	it('remembers open accordion sections per id', () => {
		const preferences = new StoragePreferences(memoryStorage());
		assert.equal(sectionOpen(preferences, 'contact.master', true), true);
		rememberSection(preferences, 'contact.master', false);
		rememberSection(preferences, 'contact.notes', true);
		assert.equal(sectionOpen(preferences, 'contact.master', true), false);
		assert.equal(sectionOpen(preferences, 'contact.notes', false), true);
	});

	it('clears tenant-scoped and legacy document preferences without touching sort/view', () => {
		const storage = memoryStorage();
		const preferences = new StoragePreferences(storage);
		preferences.write('clinks.workspace.documents.sort', { key: 'name', direction: 'asc' });
		preferences.write('clinks.workspace.documents.pinned', ['legacy']);
		preferences.write('clinks.workspace.documents.t1.offline', ['f1']);
		preferences.write('clinks.workspace.documents.t2.recent', ['d1']);
		clearDocumentPreferences(preferences, ['t1', 't2']);
		assert.deepEqual(preferences.read('clinks.workspace.documents.sort', null), { key: 'name', direction: 'asc' });
		assert.equal(preferences.read('clinks.workspace.documents.pinned', null), null);
		assert.equal(preferences.read('clinks.workspace.documents.t1.offline', null), null);
		assert.equal(preferences.read('clinks.workspace.documents.t2.recent', null), null);
	});

	it('invokes Session onClear on signOut and user change', async () => {
		const storage = memoryStorage();
		const secure = new StorageSecrets(storage);
		const cleared: TenantId[][] = [];
		let activeUser = 'u1' as UserId;
		const account = {
			snapshotFor: async (userId: UserId) => ({
				user: { id: userId, firstName: 'A', lastName: 'B' },
				memberships: [{ tenantId: (userId === 'u1' ? 't1' : 't2') as TenantId, roleId: 'r1' }],
				tenants: [{ id: (userId === 'u1' ? 't1' : 't2') as TenantId, name: 'T' }],
				roles: [{ id: 'r1', kind: 'administrator', permissions: [] }],
			}),
		} as never;
		const gateway = {
			remote: true,
			resume: async () => ({ userId: activeUser, verified: true }),
			signIn: async () => ({ status: 'authenticated' as const, userId: activeUser }),
			confirmTwoFactor: async () => activeUser,
			signUp: async () => null,
			verifyEmail: async () => activeUser,
			resendVerification: async () => undefined,
			switchTenant: async () => undefined,
			signOut: async () => undefined,
		} as never;
		const session = new Session(account, gateway, secure, (tenantIds) => {
			cleared.push([...tenantIds]);
		});
		await session.signIn('u1@example.ch', 'pw');
		activeUser = 'u2' as UserId;
		await session.signIn('u2@example.ch', 'pw');
		assert.deepEqual(cleared, [['t1']]);
		await session.signOut();
		assert.deepEqual(cleared, [['t1'], ['t2']]);
	});
});
