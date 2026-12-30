import type { MailKind } from '@clinks/domain/mail';
import type { Tx } from '@clinks/db/scope';

/** One read per batch. A newsletter opt-out leaves personal and transactional mail enabled. */
export async function loadSuppressions(tx: Tx, addresses?: readonly string[]) {
	let query = tx.selectFrom('mailSuppressions').select(['address', 'scope']);
	if (addresses) query = query.where('address', 'in', [...new Set(addresses.map((to) => to.toLowerCase()))]);
	const all = new Set<string>();
	const newsletter = new Set<string>();
	for (const row of await query.execute()) {
		(row.scope === 'all' ? all : newsletter).add(row.address.toLowerCase());
	}
	return (to: string, kind: MailKind) => {
		const address = to.toLowerCase();
		return all.has(address) || (kind === 'campaign' && newsletter.has(address));
	};
}

export async function isSuppressed(tx: Tx, to: string, kind: MailKind) {
	const blocked = await loadSuppressions(tx, [to]);
	return blocked(to, kind);
}
