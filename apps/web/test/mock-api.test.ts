import { personProfileSchema } from '@clinks/contracts/schemas';
import assert from 'node:assert/strict';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/lib/data/api-error.ts';
import { MockAuthGateway } from '../src/lib/demo/account/auth-gateway.ts';
import { mockDatabase } from '../src/lib/demo/database.ts';
import { createSeed, demoPassword } from '../src/lib/demo/seed.ts';
import type { AuthGateway } from '../src/lib/session/auth-gateway.ts';
import { Session } from '../src/lib/session/session.svelte.ts';
import { localize, setup } from './support/demo.ts';
describe('mock API', () => {
	let env: ReturnType<typeof setup>;
	beforeEach(() => {
		env = setup();
	});

	it('rolls back nested changes and emits nothing if an operation or its result fails', async () => {
		const { db } = env;
		const before = db.export().users;
		const changed = vi.fn();
		db.on(changed);
		await expect(
			db.request(() => {
				db.table('users')[0].firstName = 'Changed';
				db.table('users').pop();
				throw new Error('stop');
			}, ['users']),
		).rejects.toThrow('stop');
		expect(db.table('users')).toEqual(before);
		await expect(
			db.request(() => {
				db.table('users').pop();
				return () => 42;
			}, ['users']),
		).rejects.toThrow();
		expect(db.table('users')).toEqual(before);
		expect(changed).not.toHaveBeenCalled();
		expect(db.pending).toBe(0);
	});
	it('keeps the previous account snapshot on failed cache persistence', () => {
		const { db, storage } = env;
		const before = db.export().users;
		const changed = vi.fn();
		db.on(changed);
		vi.spyOn(storage, 'setItem').mockImplementationOnce(() => {
			throw new Error('quota');
		});
		expect(() => db.merge({ users: [{ ...before[0], firstName: 'Changed' }] })).toThrow();
		expect(db.table('users')).toEqual(before);
		expect(changed).not.toHaveBeenCalled();
	});
	it('waits for the fallback workspace if the active membership disappears during refresh', async () => {
		const gateway: AuthGateway = new MockAuthGateway(env.account, localize);
		const selection = vi.spyOn(gateway, 'switchTenant');
		const session = new Session(env.account, gateway, {
			read: (key) => env.storage.getItem(key),
			write: (key, value) => env.storage.setItem(key, value),
			remove: (key) => env.storage.removeItem(key),
		});
		await session.signIn('besi@stille.ch', demoPassword);
		const original = session.tenantId;
		const remaining = session.memberships.find((member) => member.tenantId !== original);
		assert.ok(original && remaining);
		selection.mockClear();
		await session.refresh();
		await session.switchTenant(original);
		assert.equal(selection.mock.calls.length, 0);
		env.db.replace(
			'memberships',
			env.db
				.table('memberships')
				.filter((member) => member.userId !== session.user?.id || member.tenantId !== original),
		);
		const started = Promise.withResolvers<void>();
		const selected = Promise.withResolvers<void>();
		selection.mockImplementationOnce(async () => {
			started.resolve();
			await selected.promise;
		});
		const refreshing = session.refresh();
		await started.promise;
		assert.equal(session.tenantId, original);
		selected.resolve();
		await refreshing;
		assert.deepEqual(selection.mock.calls, [[remaining.tenantId]]);
		assert.equal(session.tenantId, remaining.tenantId);
		assert.equal(JSON.parse(env.storage.getItem('clinks.workspace.session')!).tenantId, remaining.tenantId);
	});

	it('keeps tenants apart', async () => {
		env.as('besi@stille.ch', 'Stille Physio');
		const physio = await env.api.parties.list();
		env.as('besi@stille.ch', 'Stille Spitex Seeland');
		const spitex = await env.api.parties.list();
		assert.ok(physio.length > 0 && spitex.length > 0);
		assert.equal(
			physio.some((contact) => spitex.some((other) => other.id === contact.id)),
			false,
		);
	});

	it('rejects actions the role does not allow', async () => {
		env.as('jonas.keller@stille.ch');
		await assert.rejects(
			env.api.tasks.list(),
			(error: ApiError) => error.code === 'unauthorized' && error.message === '[error.unauthorized]',
		);
		assert.ok((await env.api.invoices.list()).length > 0);
	});

	it('rejects stale writes with a conflict', async () => {
		env.as('besi@stille.ch');
		const [party] = await env.api.parties.list();
		await env.api.parties.update(party.id, party.revision, { notes: 'first' });
		await assert.rejects(
			env.api.parties.update(party.id, party.revision, { notes: 'second' }),
			(error: ApiError) => error.code === 'conflict',
		);
	});

	it('returns localized field errors from the shared schema', async () => {
		env.as('besi@stille.ch');
		const [person] = await env.api.partyPeople.list();
		await assert.rejects(
			env.api.partyPeople.update(person.id, person.revision, { lastName: '' }),
			(error: ApiError) => error.code === 'validation' && error.fields.lastName === '[error.ws.required]',
		);
		const [point] = await env.api.partyContactPoints.list((row) => row.channel === 'email');
		await assert.rejects(
			env.api.partyContactPoints.update(point.id, point.revision, { value: 'nope' }),
			(error: ApiError) => error.code === 'validation' && error.fields.value === '[error.ws.invalid_email]',
		);
		assert.equal(personProfileSchema.safeParse(person).success, true);
	});

	it('writes an audit entry for every change and supports undo', async () => {
		env.as('besi@stille.ch');
		const before = env.db.table('audit').length;
		const [task] = await env.api.tasks.list();
		await env.api.tasks.remove(task.id);
		await env.api.tasks.restore(task);
		const entries = env.db.table('audit').slice(before);
		assert.deepEqual(
			entries.map((entry) => entry.action),
			['task.deleted', 'task.restored'],
		);
		assert.ok((await env.api.tasks.list()).some((row) => row.id === task.id));
	});

	it('fails on purpose when offline or when the failure rate hits', async () => {
		env.as('besi@stille.ch');
		env.conditions.offline = true;
		await assert.rejects(env.api.parties.list(), (error: ApiError) => error.code === 'offline');
		env.conditions.offline = false;
		env.conditions.failureRate = 1;
		await assert.rejects(env.api.parties.list(), (error: ApiError) => error.code === 'internal');
	});

	it('rolls back a write when browser storage is full', async () => {
		env.as('besi@stille.ch');
		const [party] = await env.api.parties.list();
		env.storage.limit = 10;
		await assert.rejects(
			env.api.parties.update(party.id, party.revision, { notes: 'x' }),
			(error: ApiError) => error.code === 'storage_full',
		);
		assert.equal(env.db.table('parties').find((row) => row.id === party.id)?.notes, party.notes);
	});

	it('survives a reload from storage', async () => {
		env.as('besi@stille.ch');
		const [party] = await env.api.parties.list();
		await env.api.parties.update(party.id, party.revision, { notes: 'persisted' });
		const reloaded = mockDatabase({
			storage: env.storage,
			seed: () => createSeed(),
			conditions: () => env.conditions,
			localize,
			sleep: async () => undefined,
		});
		assert.equal(reloaded.table('parties').find((row) => row.id === party.id)?.notes, 'persisted');
	});
});

it('does not apply a delayed write to the next active workspace or return its data', async () => {
	const { api, db, as } = setup();
	as('besi@stille.ch', 'Stille Physio');
	const count = db.table('folders').length;
	const write = api.folders.create({ name: 'First', parentId: null });
	const read = api.folders.list();
	as('besi@stille.ch', 'Stille Spitex Seeland');
	await Promise.all([
		expect(write).rejects.toMatchObject({ code: 'unauthorized' }),
		expect(read).rejects.toMatchObject({ code: 'unauthorized' }),
	]);
	expect(db.table('folders')).toHaveLength(count);
	expect(db.pending).toBe(0);
});
