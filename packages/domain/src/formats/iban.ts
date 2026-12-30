/** Strips spaces so an IBAN can be validated and encoded. */
export function compactIban(iban: string): string {
	return iban.replace(/\s+/g, '').toUpperCase();
}

/** Validates the ISO 13616 checksum and Swiss/Liechtenstein 5-digit IID; QR bills require CH or LI. */
export function isValidSwissIban(iban: string): boolean {
	const value = compactIban(iban);
	if (!/^(CH|LI)\d{2}\d{5}[0-9A-Z]{12}$/.test(value)) return false;
	const rearranged = value.slice(4) + value.slice(0, 4);
	const digits = rearranged.replace(/[A-Z]/g, (letter) => String(letter.charCodeAt(0) - 55));
	let remainder = 0;
	for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
	return remainder === 1;
}
export function formatIban(iban: string): string {
	return compactIban(iban)
		.replace(/(.{4})/g, '$1 ')
		.trim();
}
