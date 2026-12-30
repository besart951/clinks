import type { Tx } from '@clinks/db/scope';
import { sql } from 'kysely';

export async function filingContact(tx: Tx, tenantId: string, sender: string, recipients: string[]) {
	const own = await ownAddresses(tx, tenantId);
	const outgoing = own.has(sender);
	const partyId = await partyFor(tx, outgoing ? recipients.filter((address) => !own.has(address)) : [sender]);
	return { outgoing, partyId };
}

/** The addresses of the workspace's people and senders: mail from them is their own, copied in by BCC. */
async function ownAddresses(tx: Tx, tenantId: string) {
	const people = await tx
		.selectFrom('memberships')
		.innerJoin('users', 'users.id', 'memberships.userId')
		.select('users.email')
		.where('memberships.tenantId', '=', tenantId)
		.where('memberships.status', '=', 'active')
		.execute();
	const senders = await tx.selectFrom('mailSenders').select('address').execute();
	return new Set([...people.map((row) => row.email), ...senders.map((row) => row.address)].map((a) => a.toLowerCase()));
}

async function partyFor(tx: Tx, addresses: string[]): Promise<string | null> {
	const lowered = [...new Set(addresses.map((address) => address.trim().toLowerCase()).filter(Boolean))];
	if (lowered.length === 0) return null;
	const row = await tx
		.selectFrom('party_contact_points')
		.select('partyId')
		.where('channel', '=', 'email')
		.where(sql<boolean>`lower(trim(value)) = ANY(${lowered})`)
		.orderBy('isPrimary', 'desc')
		.orderBy('createdAt', 'asc')
		.executeTakeFirst();
	return row ? String(row.partyId) : null;
}
