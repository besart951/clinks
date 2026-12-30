import { expect, it, vi } from 'vitest';
import { bookingTables, localTableNames, syncedTableNames } from '@clinks/sync-schema/tables';
import { emptySnapshot, tableNames } from '../src/lib/data/snapshot.ts';
import { createWorkspaceApi } from '../src/lib/data/workspace-api.ts';
import { workspaceTable } from '../src/lib/data/workspace-tables.ts';
import { syncedWorkspaceTables } from '../src/lib/sync/synced-workspace-tables.ts';
import { insertRecord } from '../src/lib/sync/store.ts';
import { setup } from './support/demo.ts';
import { syncedStore } from './support/synced-store.ts';

it('binds every synchronized table once and exposes only append operations for clinical notes', () => {
	const { db, context } = setup();
	const source = syncedWorkspaceTables(syncedStore(), context, db);
	const open = vi.spyOn(source, 'repository');
	const api = createWorkspaceApi(source, context);
	expect(open.mock.calls.map(([name]) => name).toSorted()).toEqual(syncedTableNames.toSorted());
	for (const notes of [api.physioNotes, api.spitexNotes]) {
		expect(notes.create).toBeTypeOf('function');
		expect('update' in notes || 'remove' in notes || 'restore' in notes).toBe(false);
	}
});

it('routes local changes to a registered collection or an explicitly separate projection', () => {
	const a = emptySnapshot(),
		b = emptySnapshot();
	for (const name of tableNames) expect(a[name]).not.toBe(b[name]);
	for (const name of localTableNames) {
		const collection = workspaceTable(name);
		if (name === 'sync_access' || Object.hasOwn(bookingTables, name)) expect(collection).toBeNull();
		else expect(tableNames).toContain(collection);
	}
});

it('re-evaluates visit and work time visibility on the demo and SQLite without reopening the workspace', async () => {
	const env = setup();
	const me = env.as('besi@stille.ch', 'Stille Spitex Seeland');
	const { db, context } = env;
	const tenantId = context.tenantId();
	const store = syncedStore(['appointments', 'work_time_blocks']);
	await (
		await store.database()
	).writeTransaction(async (tx) => {
		for (const row of db.table('appointments')) await insertRecord(tx, 'appointments', row);
		for (const row of db.table('workBlocks')) await insertRecord(tx, 'work_time_blocks', row);
	});
	const remote = createWorkspaceApi(syncedWorkspaceTables(store, context, db), context);
	const appointments = db.table('appointments').filter((a) => a.tenantId === tenantId);
	const team = db.table('workBlocks').filter((row) => row.tenantId === tenantId);
	const mine = team.filter((b) => b.userId === me.id);
	expect(appointments.length).toBeGreaterThan(0);
	expect(mine.length).toBeGreaterThan(0);
	expect(team.length).toBeGreaterThan(mine.length);
	let restricted = false;
	const can = context.can;
	vi.spyOn(context, 'can').mockImplementation(
		(p) => !(restricted && (p === 'spitex.read' || p === 'time.approve')) && can(p),
	);
	for (const access of [false, true, false]) {
		restricted = access;
		for (const api of [remote, env.api]) {
			expect((await api.appointments.list()).map((a) => a.id).toSorted()).toEqual(
				restricted ? [] : appointments.map((a) => a.id).toSorted(),
			);
			expect((await api.workBlocks.list()).map((b) => b.id).toSorted()).toEqual(
				(restricted ? mine : team).map((b) => b.id).toSorted(),
			);
		}
	}
});
