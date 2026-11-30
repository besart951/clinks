import type { PartyId, TenantId, UserId } from '@clinks/domain/ids';
import type { PartyKind } from '@clinks/domain/party';
import { primaryAddress, toAddress, type PartyAddress } from '@clinks/domain/party-addresses';
import { primaryContactPoint, type PartyContactPoint } from '@clinks/domain/party-contact-points';
import type { PartyLink } from '@clinks/domain/party-links';
import { myVisits, type VisitLinkedParty } from '@clinks/domain/spitex-release';
import type { Appointment, AuditEntry, AuditTargetKind, MyVisits, VisitParty, WeekRelease } from '@clinks/domain/types';
import { rowToRecord, type SqliteRow } from '@clinks/sync-schema/mapping';
import { syncedTableNames, syncedTables } from '@clinks/sync-schema/tables';
import { MockApiError } from '../data/database.ts';
import type { RequestContext } from '../data/repository.ts';
import { workspaceTable } from '../data/workspace-tables.ts';
import type { SyncEngine } from './sync-engine.svelte.ts';

type MinimalPartyRow = {
	id: PartyId;
	tenantId: TenantId;
	kind: PartyKind;
	displayName: string;
};

function dedupeById<T extends { id: string }>(rows: readonly T[]): T[] {
	return [...new Map(rows.map((row) => [row.id, row])).values()];
}

function carePhone(points: readonly PartyContactPoint[]): string {
	const careContexts = ['care', 'private', 'emergency', 'business', 'billing'] as const;
	return (
		primaryContactPoint(points, 'phone', careContexts)?.value ??
		primaryContactPoint(points, 'mobile', careContexts)?.value ??
		''
	);
}

/** Read-only projections of server-owned data, scoped just like writable repositories. */
export class SyncedWorkspaceReads {
	readonly #engine: SyncEngine;
	readonly #context: RequestContext;
	constructor(engine: SyncEngine, context: RequestContext) {
		this.#engine = engine;
		this.#context = context;
	}
	async activity(where: (entry: AuditEntry) => boolean = () => true) {
		const tenantId = this.#context.tenantId();
		if (!tenantId || !this.#context.can('audit.read'))
			throw new MockApiError('unauthorized', this.#context.localize('error.unauthorized'));
		const db = await this.#engine.database();
		const rows = await db.getAll<{
			id: AuditEntry['id'];
			actor_id: UserId;
			action: string;
			target: string;
			created_at: string;
		}>('SELECT * FROM audit WHERE tenant_id = ?', [tenantId]);
		return rows
			.map((row): AuditEntry => {
				const kind = row.action.split('.')[0] as AuditTargetKind;
				return {
					id: row.id,
					tenantId,
					actorId: row.actor_id,
					action: row.action,
					createdAt: row.created_at,
					updatedAt: row.created_at,
					revision: 1,
					target: { kind, id: row.target || tenantId, label: row.target },
				};
			})
			.filter(where);
	}
	async exportModules() {
		const tenantId = this.#context.tenantId();
		if (!tenantId || !this.#context.can('settings.manage'))
			throw new MockApiError('unauthorized', this.#context.localize('error.unauthorized'));
		const actorId = this.#context.actorId();
		const result: Record<string, unknown[]> = {};
		const db = await this.#engine.database();
		await db.readTransaction(async (tx) => {
			for (const table of syncedTableNames) {
				if (!this.#context.can(syncedTables[table].read)) continue;
				const personal = table === 'notifications';
				const rows = await tx.getAll<SqliteRow>(
					`SELECT * FROM ${table} WHERE tenant_id = ?${personal ? ' AND user_id = ?' : ''}`,
					personal ? [tenantId, actorId] : [tenantId],
				);
				const records = (result[workspaceTable(table)] ??= []);
				for (const row of rows) records.push(rowToRecord(table, row));
			}
		});
		if (this.#context.can('audit.read')) result.audit = await this.activity();
		return result;
	}
	/**
	 * The caller's own released visits. Staff only have those on the device; planners have the whole plan, so
	 * the same rule is applied here. Clients and linked contacts come from the reduced `visit_*` projections
	 * when full directory tables are absent, and deduplicated when both match.
	 */
	async myVisits(timeZone: string): Promise<MyVisits> {
		const tenantId = this.#context.tenantId();
		const actorId = this.#context.actorId();
		if (!tenantId || !actorId || !this.#context.can('spitex.own.read'))
			throw new MockApiError('unauthorized', this.#context.localize('error.unauthorized'));
		const db = await this.#engine.database();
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
			kind: (row.kind === 'organization' ? 'organization' : 'person') as PartyKind,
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

		const emptyAddress = { street: '', houseNumber: '', zip: '', city: '' };
		const clients: VisitParty[] = parties.map((party) => {
			const partyAddrs = addresses.filter((row) => row.partyId === party.id);
			const partyPts = points.filter((row) => row.partyId === party.id);
			const bestAddr = primaryAddress(partyAddrs, ['care', 'private', 'business', 'mailing', 'billing']);
			return {
				id: party.id,
				tenantId: party.tenantId,
				kind: party.kind,
				displayName: party.displayName,
				phone: carePhone(partyPts),
				address: bestAddr ? toAddress(bestAddr) : emptyAddress,
			};
		});

		const links = dedupeById([
			...visitLinks.map((row) => rowToRecord<PartyLink>('party_links', row)),
			...fullLinks.map((row) => rowToRecord<PartyLink>('party_links', row)),
		]);
		const linked: VisitLinkedParty[] = dedupeById([...visitLinked.map(mapParty), ...parties]).map((party) => ({
			id: party.id,
			displayName: party.displayName,
			phone: carePhone(points.filter((row) => row.partyId === party.id)),
		}));

		return myVisits({ appointments: assigned, clients, releases, links, linked }, actorId, timeZone);
	}
	async people() {
		const tenantId = this.#context.tenantId();
		if (!tenantId) return [];
		const db = await this.#engine.database();
		return db.getAll<{
			id: UserId;
			name: string;
			email: string;
			avatarColor: string;
			avatarDataUrl: null;
			jobTitle: string;
		}>(
			`
			SELECT u.id, u.first_name || ' ' || u.last_name AS name, u.email, u.avatar_color AS avatarColor,
				NULL AS avatarDataUrl, m.job_title AS jobTitle
			FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.tenant_id = ?`,
			[tenantId],
		);
	}
}
