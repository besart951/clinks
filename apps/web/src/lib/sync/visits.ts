import type { Appointment } from '@clinks/domain/appointments';
import type { MyVisits, VisitParty, WeekRelease } from '@clinks/domain/care';
import type { PartyId, TenantId } from '@clinks/domain/ids';
import type { PartyKind } from '@clinks/domain/party';
import type { PartyAddress } from '@clinks/domain/party-addresses';
import type { PartyContactPoint } from '@clinks/domain/party-contact-points';
import type { PartyLink } from '@clinks/domain/party-links';
import { carePhone, myVisits, toVisitParty, type VisitLinkedParty } from '@clinks/domain/spitex-release';
import { rowToRecord, type SqliteRow } from '@clinks/sync-schema/mapping';
import type { ActiveScope, SqlReader } from './store.ts';

type MinimalPartyRow = {
	id: PartyId;
	tenantId: TenantId;
	kind: PartyKind;
	displayName: string;
};

function dedupeById<T extends { id: string }>(rows: readonly T[]): T[] {
	return [...new Map(rows.map((row) => [row.id, row])).values()];
}

/**
 * The caller's own released visits. Staff only have those on the device; planners have the whole plan, so
 * the same rule is applied here. Clients and linked contacts come from the reduced `visit_*` projections
 * when full directory tables are absent, and deduplicated when both match.
 */

export async function visitRows(
	db: SqlReader,
	{ tenantId, actorId }: ActiveScope,
	timeZone: string,
): Promise<MyVisits> {
	const releases = (
		await db.getAll<SqliteRow>('SELECT * FROM spitex_week_releases WHERE tenant_id = ?', [tenantId])
	).map((row) => rowToRecord<WeekRelease>('spitex_week_releases', row));
	const assigned = (
		await db.getAll<SqliteRow>(
			`SELECT * FROM appointments WHERE tenant_id = ? AND kind = 'spitex' AND assignee_id = ?`,
			[tenantId, actorId],
		)
	).map((row) => rowToRecord<Appointment>('appointments', row));

	const mapParty = (row: SqliteRow): MinimalPartyRow => ({
		id: row.id as PartyId,
		tenantId: row.tenant_id as TenantId,
		kind: row.kind === 'organization' ? 'organization' : 'person',
		displayName: String(row.display_name ?? ''),
	});
	const [
		visitParties,
		fullParties,
		visitAddrs,
		fullAddrs,
		visitPts,
		fullPts,
		visitLinks,
		fullLinks,
		visitLinked,
		visitLinkedPts,
	] = await Promise.all([
		db.getAll<SqliteRow>('SELECT * FROM visit_parties WHERE tenant_id = ?', [tenantId]),
		db.getAll<SqliteRow>('SELECT * FROM parties WHERE tenant_id = ?', [tenantId]),
		db.getAll<SqliteRow>('SELECT * FROM visit_party_addresses WHERE tenant_id = ?', [tenantId]),
		db.getAll<SqliteRow>('SELECT * FROM party_addresses WHERE tenant_id = ?', [tenantId]),
		db.getAll<SqliteRow>('SELECT * FROM visit_party_contact_points WHERE tenant_id = ?', [tenantId]),
		db.getAll<SqliteRow>('SELECT * FROM party_contact_points WHERE tenant_id = ?', [tenantId]),
		db.getAll<SqliteRow>('SELECT * FROM visit_links WHERE tenant_id = ?', [tenantId]),
		db.getAll<SqliteRow>('SELECT * FROM party_links WHERE tenant_id = ?', [tenantId]),
		db.getAll<SqliteRow>('SELECT * FROM visit_link_parties WHERE tenant_id = ?', [tenantId]),
		db.getAll<SqliteRow>('SELECT * FROM visit_link_contact_points WHERE tenant_id = ?', [tenantId]),
	]);

	const parties = dedupeById([...visitParties.map(mapParty), ...fullParties.map(mapParty)]);
	const addresses = dedupeById([
		...visitAddrs.map((row) => rowToRecord<PartyAddress>('party_addresses', row)),
		...fullAddrs.map((row) => rowToRecord<PartyAddress>('party_addresses', row)),
	]);
	const points = dedupeById([
		...visitPts.map((row) => rowToRecord<PartyContactPoint>('party_contact_points', row)),
		...fullPts.map((row) => rowToRecord<PartyContactPoint>('party_contact_points', row)),
		...visitLinkedPts.map((row) => rowToRecord<PartyContactPoint>('party_contact_points', row)),
	]);

	const contactPoints = Map.groupBy(points, (row) => row.partyId);
	const postalAddresses = Map.groupBy(addresses, (row) => row.partyId);
	const clients: VisitParty[] = parties.map((party) =>
		toVisitParty(party, {
			contactPoints: contactPoints.get(party.id) ?? [],
			addresses: postalAddresses.get(party.id) ?? [],
		}),
	);

	const links = dedupeById([
		...visitLinks.map((row) => rowToRecord<PartyLink>('party_links', row)),
		...fullLinks.map((row) => rowToRecord<PartyLink>('party_links', row)),
	]);
	const linked: VisitLinkedParty[] = dedupeById([...visitLinked.map(mapParty), ...parties]).map((party) => ({
		id: party.id,
		displayName: party.displayName,
		phone: carePhone(contactPoints.get(party.id) ?? []),
	}));

	return myVisits({ appointments: assigned, clients, releases, links, linked }, actorId, timeZone);
}
