import { expect, it } from 'vitest';
import type { HoldInput } from '@clinks/contracts/booking';
import { newId } from '@clinks/domain/ids';
import { recordDemoPatient } from '../src/lib/demo/booking/patient.ts';
import { newDemoBookingState } from '../src/lib/demo/booking/state.ts';
import { setup, localize } from './support/demo.ts';

function bookings() {
	const env = setup();
	env.as('besi@stille.ch', 'Stille Physio');
	const { db, context } = env;
	const tenant = context.tenantId()!;
	const assigneeId = newId<string>();
	const type = newDemoBookingState(tenant, [assigneeId], localize).types[0];
	const startsAt = '2027-01-14T10:00:00Z';
	const details: HoldInput = {
		firstName: 'Lea',
		lastName: 'Müller',
		birthday: '1990-01-25',
		email: 'family@example.ch',
		phone: '079 123 45 67',
		address: { street: 'Rain', houseNumber: '5a', city: 'Zürich', zip: '8000' },
		privacyAccepted: true,
		cancellationPolicyAccepted: true,
		typeId: type.id,
		slots: [{ assigneeId, startsAt }],
	};
	const save = (change: Partial<HoldInput> = {}) =>
		recordDemoPatient(
			db,
			tenant,
			{ ...details, ...change },
			[
				{
					appointmentId: newId(),
					startsAt,
					endsAt: '2027-01-14T10:30:00Z',
					assigneeId,
					cutoffAt: startsAt,
					status: 'confirmed',
					canSelfManage: true,
				},
			],
			type,
			localize('ui.ws.booking.source_label'),
		);
	return { db, save, details };
}
it('keeps different people at a shared address separate and attaches each visit to the right patient', async () => {
	const { db, save } = bookings();
	const first = await save();
	const other = await save({ firstName: 'Lina' });
	expect(other.partyId).not.toBe(first.partyId);
	expect(other.mismatch).toBe(true);
	expect((await save({ firstName: 'Lina' })).partyId).toBe(other.partyId);
	expect(
		db
			.table('appointments')
			.slice(-3)
			.map((v) => v.partyId),
	).toEqual([first.partyId, other.partyId, other.partyId]);
	const namesake = await save({ birthday: '2000-01-01' });
	expect(namesake.partyId).not.toBe(first.partyId);
	const ambiguous = await save({ birthday: undefined });
	expect([first.partyId, namesake.partyId]).not.toContain(ambiguous.partyId);
	expect(ambiguous.mismatch).toBe(true);
});
it('never books against an archived contact', async () => {
	const { db, save } = bookings();
	const first = await save();
	db.table('parties').find((p) => p.id === first.partyId)!.archived = true;
	expect((await save()).partyId).not.toBe(first.partyId);
});
it('compares equivalent Swiss mobile details and preserves earlier primary values when details change', async () => {
	const { db, save, details } = bookings();
	const { partyId } = await save();
	const phones = () => db.table('partyContactPoints').filter((p) => p.partyId === partyId && p.channel !== 'email');
	phones()[0].channel = 'mobile';
	const again = await save({
		lastName: 'MU\u0308LLER',
		phone: '0041791234567',
		address: { ...details.address, city: 'ZÜRICH' },
	});
	expect(again).toMatchObject({ partyId, mismatch: false });
	expect(phones()).toHaveLength(1);
	expect((await save({ phone: '078 555 55 55' })).mismatch).toBe(true);
	expect(phones().map((p) => [p.value, p.isPrimary, p.label])).toEqual([
		['+41791234567', true, ''],
		['+41785555555', false, localize('ui.ws.booking.source_label')],
	]);
});
