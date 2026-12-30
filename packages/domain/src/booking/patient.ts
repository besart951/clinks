import type { Address } from '../shared/address.ts';
import type { CalendarDate } from '../shared/records.ts';

type PatientName = { firstName: string; lastName: string; birthday?: CalendarDate | null };

const normalized = (text: string) => text.normalize('NFC').trim().toLocaleLowerCase('de-CH');

export function normalizeBookingPhone(phone: string) {
	const digits = phone.replace(/[() .-]/gu, '');
	return digits.startsWith('00') ? '+' + digits.slice(2) : /^0\d{9}$/.test(digits) ? '+41' + digits.slice(1) : digits;
}

/** The verified mailbox may belong to a family. Consider only active people at
 * that address and reuse a record only when the supplied details identify one. */
export function matchBookingPatient<T extends PatientName>(candidates: readonly T[], input: PatientName) {
	const first = normalized(input.firstName),
		last = normalized(input.lastName);
	const exact = candidates.filter(
		(person) =>
			normalized(person.firstName) === first &&
			normalized(person.lastName) === last &&
			(!person.birthday || !input.birthday || person.birthday === input.birthday),
	);
	const existing = exact.length === 1 ? exact[0] : null;
	return { existing, mismatch: !existing && candidates.length > 0 };
}

function sameAddress(a: Address, b: Address) {
	return (
		a.zip === b.zip &&
		normalized(a.street) === normalized(b.street) &&
		normalized(a.houseNumber) === normalized(b.houseNumber) &&
		normalized(a.city) === normalized(b.city)
	);
}

/** Never replace a known contact detail from a public booking. New values
 * become secondary and the practice gets a warning to review them. */
export function bookingContactChanges(
	input: { phone: string; address: Address },
	phones: readonly { value: string }[],
	privateAddresses: readonly Address[],
) {
	const value = normalizeBookingPhone(input.phone);
	const phone = phones.some((p) => normalizeBookingPhone(p.value) === value)
		? null
		: { value, isPrimary: phones.length === 0 };
	const address = privateAddresses.some((a) => sameAddress(a, input.address))
		? null
		: { isPrimary: privateAddresses.length === 0 };
	return { phone, address, mismatch: phone?.isPrimary === false || address?.isPrimary === false };
}
