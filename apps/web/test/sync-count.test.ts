import { beforeEach, expect, it, vi } from 'vitest';
import { ApiClient } from '../src/lib/data/api-client.ts';
import { SyncEngine } from '../src/lib/sync/sync-engine.svelte.ts';

const replica = vi.hoisted(() => ({
	stats: vi.fn(async () => ({ count: 0 })),
	change: () => {},
}));
vi.mock('@powersync/web', () => ({
	PowerSyncDatabase: class {
		async init() {}
		getUploadQueueStats = replica.stats;
		registerListener() {}
		async disconnectAndClear() {}
		onChange({ onChange }: { onChange: (event: { changedTables: string[] }) => void }) {
			replica.change = () => onChange({ changedTables: ['ps_data__tasks'] });
		}
	},
}));
let sync: SyncEngine;
beforeEach(async () => {
	replica.stats.mockReset();
	sync = new SyncEngine(
		new ApiClient(
			'https://example.org',
			() => 'de-CH',
			(key) => key,
		),
		'https://sync.example.org',
		{ changed: vi.fn(), rejected: vi.fn() },
	);
	await sync.database();
});

it('uses the foreground queue result even if a slow change listener publishes an earlier zero', async () => {
	const earlier = Promise.withResolvers<{ count: number }>();
	const current = Promise.withResolvers<{ count: number }>();
	replica.stats.mockImplementationOnce(() => earlier.promise).mockImplementationOnce(() => current.promise);
	replica.change();
	const check = sync.pendingCount();
	await Promise.resolve();
	current.resolve({ count: 2 });
	earlier.resolve({ count: 0 });
	expect(await check).toBe(2);
	expect(sync.pendingWrites).toBe(2);
});

it('clearing the local database invalidates background queue reads', async () => {
	const earlier = Promise.withResolvers<{ count: number }>();
	replica.stats.mockImplementationOnce(() => earlier.promise);
	replica.change();
	await sync.clear();
	earlier.resolve({ count: 8 });
	await earlier.promise;
	await Promise.resolve();
	expect(sync.pendingWrites).toBe(0);
});

it('reports a listener failure and recovers on the next read', async () => {
	replica.stats.mockRejectedValueOnce(new Error('db error'));
	replica.change();
	await Promise.resolve();
	await Promise.resolve();
	expect(sync.error).toBe('error.ws.unavailable');
	await sync.pendingCount();
	expect(sync.error).toBeNull();
});
