import { expect, it } from 'vitest';
import { newId } from '@clinks/domain/ids';
import { demoBookingAdmin } from '../src/lib/demo/booking/admin.ts';
import { DemoBookingStore, publicBookingKey } from '../src/lib/demo/booking/state.ts';
import { mockDatabase } from '../src/lib/demo/database.ts';
import { createSeed } from '../src/lib/demo/seed.ts';
import type { RequestContext } from '../src/lib/data/repository.ts';

function setup() {
	const entries = new Map<string, string>();
	let failBooking = false;
	const storage = {
		getItem: (key: string) => entries.get(key) ?? null,
		removeItem: (key: string) => entries.delete(key),
		setItem: (key: string, value: string) => {
			if (failBooking && key.startsWith('clinks.demo.booking.v1.')) throw new Error('quota');
			entries.set(key, value);
		},
	};
	const db = mockDatabase({
		storage: null,
		localize: (key) => key,
		seed: () => createSeed(new Date('2026-11-21T10:00:00Z')),
		conditions: () => ({ minLatency: 0, maxLatency: 0, offline: false, failureRate: 0 }),
		sleep: async () => {},
	});
	const tenant = db.table('tenants').find((t) => t.name === 'Stille Physio')!.id;
	const actor = db.table('users').find((u) => u.email === 'besi@stille.ch')!.id;
	const context: RequestContext = {
		tenantId: () => tenant,
		actorId: () => actor,
		can: (perm) => perm === 'booking.manage',
		booked: (module) => module === 'physio',
		localize: (key) => key,
	};
	const store = new DemoBookingStore(storage);
	const repo = demoBookingAdmin(db, context, store, () => []);
	return {
		storage,
		store,
		repo,
		context,
		actor,
		db,
		tenant,
		fail: () => {
			failBooking = true;
		},
	};
}
const closure = {
	kind: 'absence' as const,
	startsOn: '2027-02-01',
	endsOn: '2027-02-01',
	startMinute: null,
	endMinute: null,
	label: 'leave',
};
it('gives the booking manager access to their own schedule even without calendar editing', async () => {
	const { repo, actor } = setup();
	await repo.saveRules('me', []);
	expect(await repo.rules(actor)).toEqual([]);
	const result = await repo.saveOverride({ ...closure, userId: actor }, true);
	expect(result.override?.userId).toBe(actor);
});
it('limits calendar editors to their own hours and time off', async () => {
	const { repo, actor, context } = setup();
	const other = (await repo.therapists()).find((p) => p.userId !== actor)!.userId;
	const { override } = await repo.saveOverride({ ...closure, userId: other }, true);
	context.can = (p) => p === 'calendar.write';
	expect((await repo.overrides()).some((row) => row.id === override!.id)).toBe(false);
	await expect(repo.removeOverride(override!.id)).rejects.toMatchObject({ code: 'forbidden' });
	await expect(repo.saveOverride({ ...closure, userId: null }, true)).rejects.toMatchObject({ code: 'forbidden' });
	await expect(repo.rules(other)).rejects.toMatchObject({ code: 'forbidden' });
	await repo.removeOverride(newId<string>());
	await repo.saveRules('me', []);
	context.booked = () => false;
	await expect(repo.rules('me')).rejects.toMatchObject({ code: 'forbidden' });
});
it('keeps the public URL and the stored revision together when saving settings fails', async () => {
	const { repo, store, fail, tenant } = setup();
	const { publicToken: _token, ...settings } = await repo.settings();
	fail();
	await expect(repo.saveSettings({ ...settings, slug: 'renamed-practice' })).rejects.toBeDefined();
	expect(store.lookup(settings.slug!)).toBe(tenant);
	expect(store.lookup('renamed-practice')).toBeNull();
	expect((await repo.settings()).revision).toBe(settings.revision);
});
it('rolls back a decision if the booking inbox cannot be committed', async () => {
	const { repo, db, fail } = setup();
	const [entry] = await repo.inbox();
	const current = () => db.table('appointments').find((a) => a.id === entry.appointmentId)!;
	const before = structuredClone(current());
	fail();
	await expect(repo.decide(entry.appointmentId, true, '')).rejects.toMatchObject({ code: 'storage_full' });
	expect(current()).toEqual(before);
	expect(await repo.inbox()).toContainEqual(entry);
});
it('does not approve an appointment cancelled in the calendar since the inbox was loaded', async () => {
	const { repo, db } = setup();
	const [entry] = await repo.inbox();
	const row = db.table('appointments').find((a) => a.id === entry.appointmentId)!;
	row.status = 'cancelled';
	await expect(repo.decide(entry.appointmentId, true, '')).rejects.toMatchObject({ code: 'conflict' });
	expect(db.table('appointments').find((a) => a.id === row.id)?.status).toBe('cancelled');
	expect(await repo.inbox()).not.toContainEqual(entry);
});
it('validates a selected template and stores normalized unique recipients', async () => {
	const { repo } = setup();
	const { publicToken: _token, ...settings } = await repo.settings();
	await expect(repo.saveSettings({ ...settings, defaultContractTemplateId: newId<string>() })).rejects.toMatchObject({
		code: 'validation',
	});
	const next = await repo.saveSettings({ ...settings, notifyEmails: ['Ada@example.ch', 'ada@EXAMPLE.ch'] });
	expect(next.notifyEmails).toEqual(['ada@example.ch']);
});

it.each([true, false])(
	'commits the inbox decision together with the public view, storage failure %s',
	async (failure) => {
		const { repo, tenant, storage, db, fail } = setup();
		const [entry] = await repo.inbox();
		const visit = { appointmentId: entry.appointmentId, status: 'planned', canSelfManage: true };
		const original = JSON.stringify({
			holds: [],
			bookings: [
				{ tenant: 'another', visits: [visit] },
				{ tenant, visits: [visit] },
			],
		});
		storage.setItem(publicBookingKey, original);
		if (failure) {
			fail();
			await expect(repo.decide(entry.appointmentId, false, '')).rejects.toMatchObject({ code: 'storage_full' });
			expect(storage.getItem(publicBookingKey)).toBe(original);
			return;
		}
		const decline = () => repo.decide(entry.appointmentId, false, '');
		await decline();
		const revision = () => db.table('appointments').find((a) => a.id === entry.appointmentId)?.revision;
		const current = revision();
		await decline();
		expect(revision()).toBe(current);
		expect(await repo.inbox()).not.toContainEqual(entry);
		expect(JSON.parse(storage.getItem(publicBookingKey)!)).toEqual({
			holds: [],
			bookings: [
				{ tenant: 'another', visits: [visit] },
				{ tenant, visits: [{ ...visit, status: 'cancelled', canSelfManage: false }] },
			],
		});
	},
);
it('uses a conflict preview without committing the closure until confirmed', async () => {
	const { repo } = setup();
	const [entry] = await repo.inbox();
	const date = entry.startsAt.slice(0, 10);
	const input = { ...closure, userId: null, startsOn: date, endsOn: date };
	const before = await repo.overrides();
	const preview = await repo.saveOverride(input, false);
	expect(preview.override).toBeNull();
	expect(preview.conflicts.some((c) => c.appointmentId === entry.appointmentId)).toBe(true);
	expect(await repo.overrides()).toEqual(before);
	const saved = await repo.saveOverride(input, true);
	expect(await repo.overrides()).toContainEqual(saved.override);
});
