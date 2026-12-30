import { base32Uuid, uuidFromBase32, uuidToBase32 } from '../../crypto.ts';

/** The Message-ID of an outbox mail; bounces and replies point back to it. */
export function outboxMessageId(outboxId: string) {
	return `<${outboxId}@clinks.ch>`;
}

/**
 * The Return-Path of one outbox mail: `b-<outbox>-<workspace>` in base32, so a bounce names both without a lookup
 * across workspaces and survives servers that lower-case addresses.
 */
export function bounceAddress(outboxId: string, tenantId: string, domain: string) {
	return `b-${uuidToBase32(outboxId)}-${uuidToBase32(tenantId)}@${domain}`;
}

export function readBounceAddress(local: string) {
	const match = new RegExp(`^b-(${base32Uuid})-(${base32Uuid})$`).exec(local.toLowerCase());
	return match ? { outboxId: uuidFromBase32(match[1]), tenantId: uuidFromBase32(match[2]) } : null;
}
