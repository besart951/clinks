import { expect, it } from 'vitest';
import { bookingContactChanges, matchBookingPatient, normalizeBookingPhone } from '../src/booking/patient.ts';
const anna = { firstName: 'Anna', lastName: 'Zürcher', birthday: '1991-02-17' };
const child = { ...anna, firstName: 'Nina' };
const namesake = { ...anna, birthday: '2000-02-17' };
it('matches one active person at the verified address using the supplied birthday', () => {
	expect(
		matchBookingPatient([anna, child, namesake], { ...anna, firstName: ' Anna ', lastName: 'ZU\u0308RCHER' }),
	).toEqual({ existing: anna, mismatch: false });
	expect(matchBookingPatient([anna, child, namesake], { ...anna, birthday: null })).toEqual({
		existing: null,
		mismatch: true,
	});
	expect(matchBookingPatient([child, namesake], anna)).toEqual({ existing: null, mismatch: true });
	expect(matchBookingPatient([], anna)).toEqual({ existing: null, mismatch: false });
	expect(matchBookingPatient([{ ...anna, birthday: null }], anna).existing).toBeTruthy();
});
it('accepts international and national Swiss numbers and keeps international prefixes', () => {
	expect(normalizeBookingPhone('079 123 45 67')).toBe('+41791234567');
	expect(normalizeBookingPhone('0049 (172) 000.22-33')).toBe('+491720002233');
});
it('retains known primary contact details and flags only actual differences', () => {
	const address = { street: 'Gasse', houseNumber: '12b', city: 'Zürich', zip: '8000' };
	const input = { phone: '079 123 45 67', address };
	expect(bookingContactChanges(input, [], [])).toEqual({
		phone: { value: '+41791234567', isPrimary: true },
		address: { isPrimary: true },
		mismatch: false,
	});
	const phones = [{ value: '0041-79-1234567' }];
	expect(bookingContactChanges(input, phones, [{ ...address, street: 'GASSE', city: ' ZÜRICH ' }])).toEqual({
		phone: null,
		address: null,
		mismatch: false,
	});
	expect(bookingContactChanges(input, phones, [{ ...address, houseNumber: '12' }])).toEqual({
		phone: null,
		address: { isPrimary: false },
		mismatch: true,
	});
	expect(bookingContactChanges(input, [{ value: '+41445550000' }], [address])).toEqual({
		phone: { value: '+41791234567', isPrimary: false },
		address: null,
		mismatch: true,
	});
});
