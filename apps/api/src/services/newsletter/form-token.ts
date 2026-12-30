import { base32Uuid, randomLocalPart, uuidFromBase32, uuidToBase32 } from '../../crypto.ts';

/** `<workspace in base32>-<random>`: the page finds its workspace from the token alone. */
export function formToken(tenantId: string) {
	return `${uuidToBase32(tenantId)}-${randomLocalPart(12)}`;
}

export function tenantOfFormToken(token: string) {
	const match = new RegExp(`^(${base32Uuid})-[a-z0-9]{12}$`).exec(token);
	return match ? uuidFromBase32(match[1]) : null;
}
