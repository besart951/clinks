import { describe, expect, it, vi } from 'vitest';
import { uuid } from '../../src/crypto.ts';
import { TenantStores } from '../../src/adapters/documents/tenant-stores.ts';
import type { StorageRow } from '../../src/services/ports/document-stores.ts';

function config(): StorageRow {
	return {
		id: uuid(),
		tenantId: uuid(),
		provider: 'custom',
		endpoint: 'https://objects.example.test',
		region: 'test',
		bucket: 'versions',
		pathStyle: true,
		accessKeyId: 'fixture',
		secretCiphertext: 'sealed',
		secretHint: '',
		active: true,
		locationAcknowledgedAt: null,
		lastCheckAt: null,
		lastCheckOk: null,
		createdBy: uuid(),
		createdAt: new Date(0),
		updatedAt: new Date(0),
	};
}

describe('tenant document stores', () => {
	it('shares an in-flight connection within one app and keeps two app instances independent', async () => {
		const open = vi.fn(async () => 'fixture');
		const deps = { secrets: { open }, config: {}, resolveHost: async () => ['185.10.20.30'] };
		const row = config();
		const stores = new TenantStores(deps);
		const [first, second] = await Promise.all([stores.open(row), stores.open(row)]);
		expect(second).toBe(first);
		expect(await stores.open(row)).toBe(first);
		expect(open).toHaveBeenCalledExactlyOnceWith(row.secretCiphertext, row.tenantId);
		expect(await new TenantStores(deps).open(row)).not.toBe(first);
		expect(open).toHaveBeenCalledTimes(2);
	});
	it('retries a failed connection and rechecks the host before opening a secret', async () => {
		const resolveHost = vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce(['185.10.20.30']);
		const open = vi.fn(async () => 'fixture');
		const stores = new TenantStores({ secrets: { open }, config: {}, resolveHost });
		const row = config();
		await expect(stores.open(row)).rejects.toMatchObject({ status: 400 });
		expect(open).not.toHaveBeenCalled();
		await expect(stores.open(row)).resolves.toBeDefined();
		expect(resolveHost).toHaveBeenCalledTimes(2);
		expect(open).toHaveBeenCalledTimes(1);
	});
});
