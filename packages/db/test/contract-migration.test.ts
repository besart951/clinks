import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';
import { it } from 'vitest';
import { createTestDatabase } from '../src/testing.ts';

it('upgrades populated patient records, original PDF bytes and signing retry receipts together', async () => {
	const tenant = '00000000-0000-7000-8000-000000000001',
		party = '00000000-0000-7000-8000-000000000002',
		record = '00000000-0000-7000-8000-000000000003';
	const db = await createTestDatabase(async (url) => {
		const conn = new pg.Client({ connectionString: url });
		await conn.connect();
		try {
			const folder = new URL('../migrations/', import.meta.url);
			await conn.query(
				'CREATE TABLE schema_migrations(name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
			);
			for (const name of (await readdir(folder)).filter((f) => f.endsWith('.sql') && f < '0050').sort()) {
				await conn.query('BEGIN');
				await conn.query(await readFile(new URL(name, folder), 'utf8'));
				await conn.query('INSERT INTO schema_migrations(name) VALUES($1)', [name]);
				await conn.query('COMMIT');
			}
			await conn.query("INSERT INTO tenants(id,name,industry) VALUES($1,'Practice','physio')", [tenant]);
			await conn.query("INSERT INTO parties(id,tenant_id,kind) VALUES($1,$2,'person')", [party, tenant]);
			await conn.query("INSERT INTO physio_contract_templates(id,tenant_id,title,body) VALUES(uuidv7(),$1,'A',$2)", [
				tenant,
				'First\nSecond',
			]);
			await conn.query(
				"INSERT INTO physio_contracts(id,tenant_id,party_id,title,body,practice_name,patient_name,locale,expires_at,signed_at,pdf,sha256) VALUES($1,$2,$3,'A','B','C','D','de-CH',now()+interval '1 day',now(),'abc'::bytea,encode(sha256('abc'::bytea),'hex'))",
				[record, tenant, party],
			);
			await conn.query(
				"INSERT INTO auth.one_time_tokens(id,tenant_id,purpose,physio_contract_id,token_hash,expires_at,used_at,physio_signature_hash) VALUES(uuidv7(),$1,'physio_signature',$2,sha256('x'::bytea),now()+interval '1 day',now(),sha256('y'::bytea))",
				[tenant, record],
			);
		} finally {
			await conn.end();
		}
	});
	const conn = new pg.Client({ connectionString: db.ownerUrl });
	await conn.connect();
	try {
		assert.equal(
			(
				await conn.query(
					"SELECT c.id FROM contracts c JOIN contract_signers s ON s.contract_id=c.id JOIN auth.one_time_tokens t ON t.contract_signer_id=s.id WHERE c.archived_pdf_bytes='abc'::bytea AND c.sealed_pdf_sha256=encode(sha256('abc'::bytea),'hex') AND t.purpose='contract_sign' AND t.token_hash=sha256('x'::bytea) AND t.contract_signature_hash=sha256('y'::bytea)",
				)
			).rows[0]?.id,
			record,
		);
		assert.equal(
			(await conn.query("SELECT document_json#>>'{content,1,content,0,text}' AS text FROM contract_template_versions"))
				.rows[0]?.text,
			'Second',
		);
	} finally {
		await conn.end();
		await db.drop();
	}
});
