import { createDb } from '@clinks/db/client';
import { sql } from 'kysely';
import { attempt } from './probes.ts';
import type { Check } from './result.ts';

export const databaseGroup = 'Datenbank';
export async function checkDatabase(checks: Check[], url: string | undefined) {
	if (!url) return;
	const db = createDb(url, { max: 1 });
	try {
		await attempt(
			checks,
			databaseGroup,
			'Verbindung als API-Login',
			async () => {
				const { rows } = await sql<{ superuser: boolean; bypass: boolean; member: boolean }>`
				SELECT rolsuper AS superuser, rolbypassrls AS bypass, pg_has_role(current_user, 'clinks_app', 'member') AS member
				FROM pg_roles WHERE rolname = current_user`.execute(db);
				const role = rows[0];
				if (!role?.member) return 'Login ist nicht Mitglied von clinks_app.';
				if (role.superuser || role.bypass) return 'Login darf RLS umgehen (Superuser oder BYPASSRLS) — entziehen.';
				return true;
			},
			'DATABASE_URL, Netzwerk und TLS prüfen.',
		);
		await attempt(
			checks,
			databaseGroup,
			'Migrationen eingespielt',
			async () => {
				const { rows } = await sql<{ name: string }>`SELECT to_regclass('auth.storage_configs')::text AS name`.execute(
					db,
				);
				return rows[0]?.name ? true : 'Mit dem Eigentümer-Login `pnpm db:migrate` ausführen.';
			},
			'Mit dem Eigentümer-Login `pnpm db:migrate` ausführen.',
		);
		await attempt(
			checks,
			databaseGroup,
			'Logische Replikation aktiv (wal_level=logical)',
			async () => {
				const { rows } = await sql<{ wal: string }>`SELECT current_setting('wal_level') AS wal`.execute(db);
				return (
					rows[0]?.wal === 'logical' || 'Beim Anbieter logische Replikation aktivieren (Voraussetzung für PowerSync).'
				);
			},
			'Beim Anbieter logische Replikation aktivieren.',
		);
		await attempt(
			checks,
			databaseGroup,
			'Publikation für PowerSync vorhanden',
			async () => {
				const { rows } = await sql<{
					n: number;
				}>`SELECT count(*)::int AS n FROM pg_publication WHERE pubname = 'powersync'`.execute(db);
				return rows[0]?.n === 1 || 'Publikation `powersync` fehlt — Migrationen mit dem Eigentümer einspielen.';
			},
			'Migrationen prüfen.',
		);
	} finally {
		await db.destroy();
	}
}

export async function checkReplication(checks: Check[], url: string | undefined) {
	if (!url) return;
	const replication = createDb(url, { max: 1 });
	try {
		await attempt(
			checks,
			databaseGroup,
			'Replikations-Login für PowerSync',
			async () => {
				const { rows } = await sql<{
					replication: boolean;
				}>`SELECT rolreplication AS replication FROM pg_roles WHERE rolname = current_user`.execute(replication);
				return (
					rows[0]?.replication || 'Dem Login das Recht REPLICATION geben (beim verwalteten Postgres über den Anbieter).'
				);
			},
			'PS_DATA_SOURCE_URI prüfen.',
		);
	} finally {
		await replication.destroy();
	}
}
