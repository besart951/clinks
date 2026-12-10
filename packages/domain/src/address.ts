/** A postal address; the street and house number apart, as the QR bill's structured address asks. */
export interface Address {
	/** Optional on older snapshots. */
	country?: string;
	extra?: string;
	street: string;
	/** Kept apart from the street, as the QR bill's structured address asks. */
	houseNumber: string;
	zip: string;
	city: string;
}

/** An address with nothing in it yet; a new object each time, as forms edit it in place. */
export function emptyAddress(): Address {
	return { street: '', houseNumber: '', zip: '', city: '' };
}

/** «57», «12a», «3-5», «14/2». */
const houseNumber = /^(.*\S)\s+(\d+\s?[a-z]?(?:[-/]\d+[a-z]?)?)$/iu;

/**
 * Splits «Bahnhofstrasse 57» into street and house number, e.g. after the browser autofills the whole line into
 * the street field. Anything else stays the street.
 */
export function splitStreet(line: string): Pick<Address, 'street' | 'houseNumber'> {
	const match = houseNumber.exec(line.trim());
	return match
		? { street: match[1], houseNumber: match[2].replace(/\s/gu, '') }
		: { street: line.trim(), houseNumber: '' };
}

/** «Bahnhofstrasse 57». Older records may lack the house number and carry it in the street. */
export function streetLine(address: Address): string {
	return [address.street, address.houseNumber].filter(Boolean).join(' ');
}

export function isDomesticAddress(country?: string): boolean {
	return (country?.trim().toUpperCase() || 'CH') === 'CH';
}

export function validPostcode(zip: string, country?: string): boolean {
	return !isDomesticAddress(country) || /^(\d{4,5})?$/u.test(zip);
}

/** Postal lines for correspondence; domestic addresses need no country suffix. */
export function postalLines(address: Address): string[] {
	const country = address.country?.trim().toUpperCase();
	return [
		address.extra?.trim() ?? '',
		streetLine(address),
		`${address.zip} ${address.city}`.trim(),
		country && country !== 'CH' ? country : '',
	].filter(Boolean);
}

export function formatAddress(address: Address): string {
	return postalLines(address).join(', ');
}
