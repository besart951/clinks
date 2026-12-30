import { expect, it, vi } from 'vitest';
import type { HoldInput } from '@clinks/contracts/booking';
import { newId, type PartyId } from '@clinks/domain/ids';
import { demoPublicBooking } from '../src/lib/demo/booking/public.ts';
import { DemoBookingStore, newDemoBookingState, publicBookingKey } from '../src/lib/demo/booking/state.ts';
import { StoragePreferences } from '../src/lib/platform/web-storage.ts';

function fixture() {
	const entries = new Map<string, string>();
	const storage = {
		getItem: (key: string) => entries.get(key) ?? null,
		removeItem: (key: string) => entries.delete(key),
		setItem: (key: string, value: string) => entries.set(key, value),
	};
	const store = new DemoBookingStore(storage);
	const assigneeId = newId<string>(),
		tenant = newId<string>(),
		key = 'test-praxis';
	const state = newDemoBookingState(tenant, [assigneeId], (k) => k);
	state.brand = {
		name: 'Test',
		logoDataUrl: null,
		brandColor: '#008844',
		address: { street: 'Weg', houseNumber: '1', zip: '8000', city: 'Zürich' },
		therapists: [{ userId: assigneeId, displayName: 'Anna', jobTitle: 'Therapie', avatarColor: '#008844' }],
	};
	state.overrides = [];
	state.settings.slug = key;
	state.settings.minNoticeMinutes = 0;
	state.settings.maxOpenBookingsPerEmail = 1;
	const type = state.types[0];
	type.bufferAfterMinutes = 15;
	store.write(tenant, state);
	const clock = { now: Date.parse('2027-01-04T06:00:00Z') };
	const recordDemoPatient = vi.fn(async () => ({ partyId: newId<PartyId>(), seriesId: null, mismatch: false }));
	const applyDemoVisits = vi.fn(async () => {});
	const api = demoPublicBooking(
		{ t: (key) => key, locale: () => 'de-CH' },
		{
			store,
			db: new StoragePreferences(storage),
			baseUrl: 'https://demo.invalid/',
			now: () => clock.now,
			hasCatalog: () => false,
			issueBookingAgreement: async () => null,
			recordDemoPatient,
			applyDemoVisits,
		},
	);
	const slot = { assigneeId, startsAt: '2027-01-05T08:00:00.000Z' };
	const payload: HoldInput = {
		typeId: type.id,
		slots: [slot],
		firstName: 'Lea',
		lastName: 'Test',
		phone: '079 123 45 67',
		email: 'Lea@example.ch',
		address: state.brand.address,
		privacyAccepted: true,
		cancellationPolicyAccepted: true,
	};
	const hold = () => api.hold(key, payload);
	const confirm = (id: string) => api.confirm(key, id, '000000');
	return {
		stored: () => storage.getItem(publicBookingKey),
		api,
		key,
		tenant,
		payload,
		slot,
		store,
		clock,
		hold,
		confirm,
		recordDemoPatient,
		applyDemoVisits,
	};
}

it('keeps one receipt when the same reservation is confirmed twice and stops replay at expiry', async () => {
	const { hold, confirm, clock, recordDemoPatient } = fixture();
	const reserved = await hold();
	const [a, b] = await Promise.all([confirm(reserved.holdId), confirm(reserved.holdId)]);
	expect(a).toEqual(b);
	expect(recordDemoPatient).toHaveBeenCalledOnce();
	clock.now = Date.parse(reserved.expiresAt);
	await expect(confirm(reserved.holdId)).rejects.toMatchObject({ status: 410 });
});
it('counts pending and confirmed visits per normalized address and accepts cancellation at the exact cutoff', async () => {
	const { stored, api, key, payload, slot, hold, confirm, clock, applyDemoVisits } = fixture();
	const { holdId } = await hold();
	const another = () =>
		api.hold(key, { ...payload, email: 'lea@example.ch', slots: [{ ...slot, startsAt: '2027-01-06T08:00:00.000Z' }] });
	await expect(another()).rejects.toMatchObject({ status: 429 });
	const receipt = await confirm(holdId);
	await expect(another()).rejects.toMatchObject({ status: 429 });
	const token = receipt.manageUrl.split('/').at(-1)!;
	const visit = receipt.appointments[0];
	clock.now = Date.parse(visit.cutoffAt);
	expect((await api.manage(token)).appointments[0].canSelfManage).toBe(true);
	await api.cancel(token, visit.appointmentId);
	expect(applyDemoVisits).toHaveBeenCalledOnce();
	expect(stored()).not.toContain('lea@example.ch');
	await expect(another()).resolves.toHaveProperty('holdId');
});
it('honors an absence approved during the hold even if it starts only in the post-visit buffer', async () => {
	const { hold, confirm, store, slot, tenant, recordDemoPatient } = fixture();
	const reserved = await hold();
	const state = store.read(tenant)!;
	state.types[0].bufferAfterMinutes = 0;
	store.write(tenant, state);
	store.saveVacations(tenant, [{ ...slot, startsAt: '2027-01-05T08:50:00Z', endsAt: '2027-01-05T09:30:00Z' }]);
	await expect(confirm(reserved.holdId)).rejects.toMatchObject({ status: 409 });
	expect(recordDemoPatient).not.toHaveBeenCalled();
});
it('rejects a disallowed series and expires a hold after repeated wrong codes', async () => {
	const { api, key, payload, slot, hold, confirm } = fixture();
	await expect(
		api.hold(key, { ...payload, slots: [slot, { ...slot, startsAt: '2027-01-06T08:00:00.000Z' }] }),
	).rejects.toMatchObject({ status: 422 });
	const { holdId } = await hold();
	for (let index = 1; index <= 5; index++)
		await expect(api.confirm(key, holdId, '123456')).rejects.toMatchObject({ status: index === 5 ? 410 : 422 });
	await expect(confirm(holdId)).rejects.toMatchObject({ status: 410 });
});

it('treats repeated changes as no-ops and keeps unknown appointments outside the link', async () => {
	const { api, hold, confirm, slot, applyDemoVisits } = fixture();
	const receipt = await confirm((await hold()).holdId);
	const token = receipt.manageUrl.split('/').at(-1)!;
	const id = receipt.appointments[0].appointmentId;
	await api.reschedule(token, id, slot);
	expect(applyDemoVisits).not.toHaveBeenCalled();
	await expect(api.cancel(token, newId<string>())).rejects.toMatchObject({ status: 404 });
	await api.cancel(token, id);
	await api.cancel(token, id);
	await api.cancel(token);
	expect(applyDemoVisits).toHaveBeenCalledOnce();
});
it('rechecks the current practice cutoff before showing or changing a visit', async () => {
	const { api, hold, confirm, store, tenant, clock, applyDemoVisits } = fixture();
	const receipt = await confirm((await hold()).holdId);
	const token = receipt.manageUrl.split('/').at(-1)!;
	const { appointmentId, cutoffAt } = receipt.appointments[0];
	clock.now = Date.parse(cutoffAt);
	const state = store.read(tenant)!;
	state.settings.cancellationCutoffHours++;
	store.write(tenant, state);
	expect((await api.manage(token)).appointments[0].canSelfManage).toBe(false);
	await expect(api.cancel(token, appointmentId)).rejects.toMatchObject({ status: 409 });
	expect(applyDemoVisits).not.toHaveBeenCalled();
});

it('publishes only the assigned staff with online hours and filters hidden identifiers', async () => {
	const { store, tenant, slot, key, api } = fixture();
	const state = store.read(tenant)!;
	const hidden = newId<string>(),
		inactive = newId<string>();
	state.brand!.therapists.push({ userId: hidden, displayName: 'Not online', jobTitle: '', avatarColor: '#222222' });
	state.rules[inactive] = state.rules[slot.assigneeId];
	const type = state.types[0];
	state.types = [
		{ ...type, assigneeIds: [slot.assigneeId, hidden, inactive] },
		{ ...type, id: newId<string>(), assigneeIds: [hidden] },
	];
	store.write(tenant, state);
	const { bookingTypes, therapists } = await api.details(key);
	expect(therapists.map((t) => t.userId)).toEqual([slot.assigneeId]);
	expect(bookingTypes.map((t) => t.assigneeIds)).toEqual([[slot.assigneeId]]);
	const month = await api.month(key, type.id, '2027-01');
	expect(new Set(month.days.flatMap((day) => day.slots.map((s) => s.assigneeId)))).toEqual(new Set([slot.assigneeId]));
});
