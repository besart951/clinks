import { expect, it, vi } from 'vitest';
import { DemoBookingStore } from '../src/lib/demo/booking/state.ts';
import { demoVacations } from '../src/lib/demo/time/vacations.ts';
import { setup } from './support/demo.ts';

function fixture() {
	const env = setup();
	const { db, context, as, storage } = env;
	const employee = as('sandra.roth@stille.ch', 'Stille Physio');
	const tenantId = context.tenantId()!;
	const bookings = new DemoBookingStore(storage);
	const decide = demoVacations(db, context, bookings);
	const input = {
		userId: employee.id,
		startsOn: '2027-05-10',
		endsOn: '2027-05-11',
		startsPm: true,
		endsAm: false,
		note: '',
	};
	const direct = () => decide({ action: 'direct', input, confirm: true });
	const admin = () => as('besi@stille.ch', 'Stille Physio');
	const days = () =>
		db
			.table('workDays')
			.filter(
				(d) =>
					d.tenantId === tenantId && d.userId === employee.id && d.date >= input.startsOn && d.date <= input.endsOn,
			);
	return { ...env, bookings, decide, input, direct, admin, days, tenantId };
}

it.each(['workspace', 'calendar'])(
	'leaves no vacation or booking block after a %s storage failure',
	async (failure) => {
		const { storage, db, bookings, tenantId, admin, direct, days } = fixture();
		admin();
		const before = db.export();
		const write = storage.setItem.bind(storage);
		vi.spyOn(storage, 'setItem').mockImplementation((key, value) => {
			if (key.startsWith(failure === 'workspace' ? 'clinks.workspace.' : 'clinks.demo.vacations.'))
				throw new Error('full');
			write(key, value);
		});
		await expect(direct()).rejects.toMatchObject({ code: 'storage_full' });
		expect(days()).toEqual([]);
		expect(db.export()).toEqual(before);
		expect(bookings.vacations(tenantId)).toEqual([]);
	},
);
it('rejects approval after an employee loses membership', async () => {
	const { api, db, input, tenantId, admin, decide, days } = fixture();
	const request = await api.vacationRequests.create({
		...input,
		status: 'pending',
		reason: '',
		decidedAt: null,
		decidedBy: null,
	});
	admin();
	db.table('memberships').find((m) => m.tenantId === tenantId && m.userId === input.userId)!.status = 'inactive';
	await expect(
		decide({ action: 'approve', id: request.id, revision: request.revision, confirm: true }),
	).rejects.toMatchObject({ code: 'forbidden' });
	expect(days()).toEqual([]);
});
it('cancels linked days once, preserving existing notes and removing the booking block', async () => {
	const { db, bookings, tenantId, admin, direct, days, decide } = fixture();
	admin();
	await direct();
	const [first, last] = days();
	expect([first.half, last.half]).toEqual([true, false]);
	expect(bookings.vacations(tenantId)).toHaveLength(1);
	first.note = 'Kurs';
	const cmd = { action: 'cancel' as const, id: first.vacationRequestId!, revision: 1, reason: 'Verschoben' };
	await expect(decide(cmd)).resolves.toEqual({ saved: true, conflicts: 0 });
	expect(days()).toMatchObject([{ id: first.id, note: 'Kurs', kind: 'work', half: false }]);
	expect(days()[0]).not.toHaveProperty('vacationRequestId');
	expect(bookings.vacations(tenantId)).toEqual([]);
	await expect(decide(cmd)).rejects.toMatchObject({ code: 'conflict' });
	expect(db.table('vacationRequests').find((v) => v.id === cmd.id)?.revision).toBe(2);
});
