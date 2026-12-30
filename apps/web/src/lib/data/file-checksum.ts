export async function checksum(bytes: Uint8Array) {
	const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
	return btoa(String.fromCharCode(...new Uint8Array(hash)));
}
