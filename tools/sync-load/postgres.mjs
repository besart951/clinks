import { setTimeout as sleep } from 'node:timers/promises';
import { Client } from 'pg';
import { labUrl } from './fixtures.mjs';

// Only fixed aggregates leave PostgreSQL. Never export statements, parameters or row contents.
const statements = `
 select case when d.datname=current_database() then 'api'
    when query ilike '%bucket_parameters%' and query ilike '%jsonb_array_elements%' then 'lookup'
    else 'storageOther' end as name,
    sum(calls) as calls, sum(plans) as plans, sum(total_plan_time) as plan_ms,
    sum(total_exec_time) as exec_ms, sum(wal_bytes) as wal_bytes
 from pg_stat_statements s join pg_database d on s.dbid=d.oid join pg_roles r on s.userid=r.oid
 where (d.datname=current_database() and r.rolname='clinks_api')
    or (d.datname='powersync_storage' and query not ilike '%pg_stat_%')
 group by 1`;

const tables = `
 select relname as name, seq_scan, seq_tup_read, coalesce(idx_scan,0) as idx_scan,
 coalesce(idx_tup_fetch,0) as idx_tup_fetch, n_tup_ins,n_tup_upd,n_tup_del
 from pg_stat_user_tables where schemaname=$1 and relname=any($2)`;

const replication = `
 select 'replication' as name, total_txns, total_bytes,
 pg_wal_lsn_diff(pg_current_wal_insert_lsn(),'0/0') as cluster_wal_bytes
 from pg_stat_replication_slots`;

export function difference(start, end) {
	if (start.generation !== end.generation) throw Error('PostgreSQL counters reset or statements evicted');
	const result = { elapsedMs: end.time - start.time };
	for (const [name, counters] of Object.entries(start.groups)) {
		const delta = {};
		for (const [key, value] of Object.entries(counters)) {
			const change = Number(end.groups[name]?.[key]) - Number(value);
			if (!Number.isFinite(change) || change < 0) throw Error('Invalid counter ' + name + '.' + key);
			delta[key] = change;
		}
		result[name] = delta;
	}
	return result;
}

export function monitor(mode) {
	const url = new URL(labUrl(process.env));
	const source = new Client({ connectionString: url.href });
	url.pathname = '/powersync_storage';
	const storage = new Client({ connectionString: url.href });
	async function prepare() {
		await Promise.all([source.connect(), storage.connect()]);
		const {
			rows: [settings],
		} = await storage.query(
			"select current_setting('enable_hashjoin') as hash, current_setting('enable_mergejoin') as merge",
		);
		const expected = mode === 'postgres-index' ? 'off' : 'on';
		if (settings.hash !== expected || settings.merge !== expected) throw Error('Unexpected lab planner settings');
		// Avoid comparing a cold, unanalysed table with a later, analysed one.
		for (let i = 0; i < 120; i++) {
			const result = await storage.query(
				"select 1 from pg_stat_user_tables where schemaname='powersync' and relname='bucket_parameters' and last_autoanalyze is not null",
			);
			if (result.rowCount) return;
			await sleep(1000);
		}
		throw Error('Missing initial statistics on bucket_parameters');
	}
	async function snapshot() {
		const time = performance.now();
		const [queries, sync] = await Promise.all([
			source.query(statements),
			storage.query(tables, ['powersync', ['bucket_parameters', 'bucket_data', 'current_data']]),
		]);
		const app = await source.query(tables, ['public', ['tasks', 'sync_access', 'audit']]);
		const slot = await source.query(replication);
		const generation = await source.query(
			"select stats_reset::text || '/' || dealloc as id from pg_stat_statements_info",
		);
		if (app.rowCount !== 3 || sync.rowCount !== 3 || slot.rowCount !== 1)
			throw Error('Incomplete PostgreSQL statistics');
		const groups = Object.fromEntries(
			[...queries.rows, ...app.rows, ...sync.rows, ...slot.rows].map(({ name, ...counters }) => [name, counters]),
		);
		// The API may have no statements yet before the first request.
		groups.api ??= { calls: 0, plans: 0, plan_ms: 0, exec_ms: 0, wal_bytes: 0 };
		if (!groups.lookup || !groups.storageOther) throw Error('Missing PowerSync statements');
		return { time, groups, generation: generation.rows[0].id };
	}
	return {
		prepare,
		snapshot,
		async report(before, end) {
			const total = difference(before, await snapshot());
			if (!total.lookup.calls) throw Error('No bucket parameter queries measured');
			return { load: difference(before, end), total };
		},
		close: () => Promise.all([source.end(), storage.end()]),
	};
}
