import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';
import { it } from 'vitest';
import { migrate } from '../src/migrate.ts';
import { createTestDatabase } from '../src/testing.ts';

async function legacyDatabase(conn: pg.Client) {
	const folder = new URL('../migrations/', import.meta.url);
	await conn.query(
		'CREATE TABLE schema_migrations(name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
	);
	for (const name of (await readdir(folder)).filter((f) => f.endsWith('.sql') && f < '0066').sort()) {
		await conn.query('BEGIN');
		await conn.query(await readFile(new URL(name, folder), 'utf8'));
		await conn.query('INSERT INTO schema_migrations(name) VALUES($1)', [name]);
		await conn.query('COMMIT');
	}
	await conn.query(`
		ALTER TABLE auth.media_orders ADD COLUMN offer_id uuid NOT NULL;
		DROP INDEX auth.media_order_one_open_purchase;
		CREATE UNIQUE INDEX media_order_one_open_purchase ON auth.media_orders(tenant_id,scope,viewer_id,offer_id)
			WHERE status IN ('pending','active','past_due','ending');
		ALTER POLICY scoped_media_system ON auth.media_grants USING (tenant_id=current_tenant_id() AND current_user_id() IS NULL);
		INSERT INTO schema_migrations(name) VALUES('0066_audit_hardening.sql');
		DO $$
		DECLARE t uuid:=uuidv7(); o uuid:=uuidv7(); v uuid:=uuidv7(); m uuid:=uuidv7(); viewer uuid:=uuidv7();
		BEGIN
			INSERT INTO tenants(id,name,industry) VALUES(t,'Practice','physio');
			INSERT INTO auth.media_merchants(id,tenant_id,scope,seller) VALUES(m,t,'physio','Test');
			INSERT INTO media_offers(id,tenant_id,scope,current_version_id) VALUES(o,t,'physio',v);
			INSERT INTO media_offer_versions(id,tenant_id,scope,offer_id,merchant_id,title,terms,amount_rappen,unit,units)
				VALUES(v,t,'physio',o,m,'Test','Test',100,'day',1);
			INSERT INTO auth.media_viewers(id,tenant_id,scope,email) VALUES(viewer,t,'physio','test@example.ch');
			INSERT INTO auth.media_orders(id,tenant_id,scope,viewer_id,offer_version_id,offer_id,seller,payment_account)
				VALUES(uuidv7(),t,'physio',viewer,v,uuidv7(),'Test','acct');
		END $$;
	`);
}

async function orders(conn: pg.Client) {
	return (await conn.query("SELECT (to_jsonb(o)-'legacy_purchase_slot')::text AS value FROM auth.media_orders o")).rows;
}

it('rolls back inconsistent 0066 links and preserves valid orders and the original migration history', async () => {
	let before: unknown;
	const db = await createTestDatabase(async (url) => {
		const conn = new pg.Client({ connectionString: url });
		await conn.connect();
		try {
			await legacyDatabase(conn);
			const inconsistent = await orders(conn);
			await assert.rejects(migrate(url), /stored offer_id differs/);
			assert.deepEqual(await orders(conn), inconsistent);
			assert.equal((await conn.query("SELECT name FROM schema_migrations WHERE name LIKE '0066%'")).rowCount, 1);
			await conn.query(
				'UPDATE auth.media_orders o SET offer_id=v.offer_id FROM media_offer_versions v WHERE v.id=o.offer_version_id',
			);
			before = await orders(conn);
		} finally {
			await conn.end();
		}
	});
	const conn = new pg.Client({ connectionString: db.ownerUrl });
	await conn.connect();
	try {
		assert.deepEqual(await orders(conn), before);
		assert.deepEqual(
			(await conn.query("SELECT name FROM schema_migrations WHERE name LIKE '0066%' ORDER BY name")).rows,
			[{ name: '0066_audit_hardening.sql' }, { name: '0066_review_integrity.sql' }],
		);
		assert.equal(
			(
				await conn.query(`SELECT FROM pg_policies WHERE schemaname='auth' AND tablename='media_grants'
			AND policyname='scoped_media_system' AND qual LIKE '%media_can%'`)
			).rowCount,
			1,
		);
		assert.equal(
			(
				await conn.query(`SELECT FROM pg_constraint WHERE conrelid='auth.media_orders'::regclass
			AND conname='media_order_one_open_purchase' AND contype='x'`)
			).rowCount,
			1,
		);
		assert.deepEqual(await migrate(db.ownerUrl), []);
	} finally {
		await conn.end();
		await db.drop();
	}
});
