import type { PartyId } from '@clinks/domain/ids';
import type { TableReader } from '../../data/database.ts';

export function activePatient(db: TableReader, tenant: string, party: string): party is PartyId {
	return (
		db.table('parties').some((p) => p.tenantId === tenant && p.id === party && !p.archived) &&
		db.table('partyRoles').some((r) => r.tenantId === tenant && r.partyId === party && r.role === 'patient')
	);
}

/** Check the same unambiguous address at invitation, assignment and playback. */
export function deliveryAddress(db: TableReader, tenant: string, party: string, email: string) {
	if (!activePatient(db, tenant, party)) return false;
	const ids = new Set(
		db
			.table('partyContactPoints')
			.filter((p) => p.tenantId === tenant && p.channel === 'email' && p.value.trim().toLowerCase() === email)
			.map((p) => p.partyId),
	);
	return (
		ids.has(party) &&
		!db.table('parties').some((p) => p.tenantId === tenant && p.id !== party && !p.archived && ids.has(p.id))
	);
}
