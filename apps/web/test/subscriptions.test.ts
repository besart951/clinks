import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { newId, type TenantId } from '@clinks/domain/ids';
import { moduleKeys, type Permission } from '@clinks/domain/modules';
import { administratorPermissions } from '@clinks/domain/permissions';
import { syncGroups, type SyncScope, type SyncStream } from '@clinks/domain/sync-demand';
import { WorkspaceSubscriptions } from '../src/lib/sync/subscriptions.ts';

const id = newId<TenantId>();
function scope(...permissions: Permission[]): SyncScope {
	return { tenant: { id, plan: 'business', enabledModules: [...moduleKeys] }, role: { tenantId: id, permissions } };
}

function fixture() {
	const manager = new WorkspaceSubscriptions();
	const active = new Set<SyncStream>();
	const opened: SyncStream[] = [];
	const source = {
		syncStream: (name: SyncStream) => ({
			async subscribe({ ttl }: { ttl: number }) {
				assert(ttl > 0 && ttl <= 10);
				assert(!active.has(name), name);
				opened.push(name);
				active.add(name);
				return {
					unsubscribe() {
						assert(active.delete(name), name);
					},
				};
			},
		}),
	};
	return { active, opened, source, select: (profile: SyncScope | null) => manager.select(source, profile) };
}

describe('workspace stream handles', () => {
	it('serializes overlapping grants, revocations and module changes without duplicate handles', async () => {
		const { active, opened, select } = fixture();
		const planner = scope('planner.read');
		const both = scope('planner.read', 'spitex.read');
		await Promise.all([select(planner), select(both), select(both)]);
		assert(active.has('visit_services'));
		assert(active.has('tasks'));
		assert(!active.has('invoices'));
		assert.equal(opened.length, active.size);
		await select(planner);
		assert.deepEqual(active, new Set(['system', 'directory', 'notifications', 'tasks', 'task_comments']));
		await select(both);
		assert(active.has('visit_services'));
		const disabled = scope('planner.read', 'spitex.read');
		disabled.tenant.enabledModules = ['planner'];
		await select(disabled);
		assert(!active.has('visit_services'));
		assert.equal(opened.filter((name) => name === 'tasks').length, 1);
		await select(null);
		assert.equal(active.size, 0);
	});
	it('subscribes every administrator stream once and drains pending work before clearing', async () => {
		const { active, opened, select } = fixture();
		const admin = scope(...administratorPermissions);
		await select(admin);
		assert.deepEqual(active, new Set(Object.values(syncGroups).flatMap((group) => [...group.streams])));
		assert.equal(opened.length, active.size);
		assert.ok(active.has('vacation_requests'));
		await Promise.all([select(null), select(admin), select(null)]);
		assert.equal(active.size, 0);
	});
	it('can retry after an SDK failure without leaking partial subscriptions', async () => {
		const { source, active, select } = fixture();
		const original = source.syncStream;
		source.syncStream = (name) => {
			if (name === 'tasks') throw Error('subscription failed');
			return original(name);
		};
		const planner = scope('planner.read');
		await assert.rejects(select(planner), /subscription failed/);
		source.syncStream = original;
		await select(planner);
		assert(active.has('tasks'));
		await select(null);
		assert.equal(active.size, 0);
	});
});
