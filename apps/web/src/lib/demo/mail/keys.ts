/** A real RSA public key, so the records look like the ones the API shows. */
export async function demoPublicKey() {
	const pair = await crypto.subtle.generateKey(
		{ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
		true,
		['sign', 'verify'],
	);
	const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
	let binary = '';
	for (const byte of spki) binary += String.fromCharCode(byte);
	return btoa(binary);
}
