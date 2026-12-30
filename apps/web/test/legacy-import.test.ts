import { expect, it, vi } from 'vitest';
import { WorkspaceCache, emptySnapshot } from '../src/lib/data/database.ts';
import { importWorkspace } from '../src/lib/data/import-workspace.ts';
import { localize, setup } from './support/demo.ts';

function oldWorkspace() {
	const { as, db, context } = setup();
	const actor = as('besi@stille.ch', 'Stille Physio');
	const tenant = db.table('tenants').find((row) => row.id === context.tenantId())!;
	const source = new WorkspaceCache({ localize, seed: emptySnapshot, storage: null });
	const task = db.table('tasks').find((row) => row.tenantId === tenant.id)!;
	const folder = db.table('folders').find((row) => row.tenantId === tenant.id)!;
	source.table('tasks').push(structuredClone(task));
	source.table('folders').push(structuredClone(folder));
	const request = vi.fn(async () => {});
	return {
		db,
		actor,
		source,
		task,
		folder,
		tenant,
		request,
		run: () => importWorkspace(request, source, tenant.id, actor.id, db),
	};
}

it('imports enabled modules and retains other source rows for a later subscription', async () => {
	const { run, request, source, task, folder, tenant } = oldWorkspace();
	tenant.enabledModules = tenant.enabledModules.filter((key) => key !== 'planner');
	await run();
	expect(request).toHaveBeenCalledWith({
		ops: [expect.objectContaining({ table: 'folders', id: folder.id })],
	});
	expect(source.table('folders')).toHaveLength(0);
	expect(source.table('tasks')).toEqual([task]);
	tenant.enabledModules.push('planner');
	await run();
	expect(request).toHaveBeenLastCalledWith({
		ops: [expect.objectContaining({ table: 'tasks', id: task.id })],
	});
	expect(source.table('tasks')).toHaveLength(0);
});

it('does not grant access through a cached role belonging to a second workspace', async () => {
	const { run, request, source, task, folder, tenant, db, actor } = oldWorkspace();
	const membership = db.table('memberships').find((row) => row.userId === actor.id && row.tenantId === tenant.id)!;
	membership.roleId = db.table('roles').find((row) => row.tenantId !== tenant.id && row.kind === 'administrator')!.id;
	await run();
	expect(request).not.toHaveBeenCalled();
	expect(source.table('folders')).toEqual([folder]);
	expect(source.table('tasks')).toEqual([task]);
});

it('keeps every row when the API rejects the batch', async () => {
	const { request, run, source, task, folder } = oldWorkspace();
	request.mockRejectedValueOnce(new Error('rejected'));
	await expect(run()).rejects.toThrow('rejected');
	expect(source.table('folders')).toEqual([folder]);
	expect(source.table('tasks')).toEqual([task]);
});
