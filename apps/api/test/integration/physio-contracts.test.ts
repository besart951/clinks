import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { inScope } from '@clinks/db/scope';
import { sql } from 'kysely';
import { beforeAll, afterAll, describe, it } from 'vitest';
import { uuid } from '../../src/crypto.ts';
import { personPartyOps } from './fixtures.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
let admin: Awaited<ReturnType<Api['administrator']>>;
let foreign: Awaited<ReturnType<Api['administrator']>>;
let docsOnly: Awaited<ReturnType<Api['member']>>;
let patient: string;
const content = { title: 'Therapieauftrag', body: 'Erste Sitzung.\nDanach erneute Rücksprache.' };
const signature = {
	signerName: 'Lea Muster',
	place: 'Bern',
	consent: true,
	strokes: [
		[
			{ x: 0.1, y: 0.5 },
			{ x: 0.5, y: 0.3 },
		],
	],
};
const templates = '/physio/contract-templates';
const call = (method: string, path: string, body?: unknown, token?: string) =>
	api.client().call(method, path, { body, token });
const publicCall = (action: 'sign' | 'preview', body: unknown) =>
	call('POST', '/public/physio-contracts/' + action, body);
const path = () => '/physio/patients/' + patient + '/contracts';

beforeAll(async () => {
	api = await startApi();
	admin = await api.administrator('clinical@example.ch', 'Praxis A');
	foreign = await api.administrator('clinical-b@example.ch', 'Praxis B');
	docsOnly = await api.member(admin, 'clinical-docs@example.ch', [
		'documents.read',
		'documents.write',
		'contacts.read',
	]);
	const person = personPartyOps();
	patient = person.id;
	person.ops.push({
		op: 'PUT',
		table: 'party_roles',
		id: uuid(),
		data: { party_id: patient, role: 'patient', status: null },
	});
	assert.equal((await call('POST', '/sync/write', { ops: person.ops }, admin.token)).status, 200);
});
afterAll(async () => {
	await api?.stop();
});
describe('clinical contracts', () => {
	it('applies tenant, clinical and patient permissions even to staff with document access', async () => {
		assert.equal((await call('GET', templates)).status, 401);
		assert.equal((await call('GET', templates, undefined, docsOnly.token)).status, 403);
		assert.equal((await call('POST', path(), content, docsOnly.token)).status, 403);
		assert.equal((await call('POST', path(), content, foreign.token)).status, 404);
		const other = personPartyOps();
		assert.equal((await call('POST', '/sync/write', { ops: other.ops }, admin.token)).status, 200);
		assert.equal((await call('POST', '/physio/patients/' + other.id + '/contracts', content, admin.token)).status, 404);
		const publication =
			await sql`SELECT tablename FROM pg_publication_tables WHERE pubname='powersync' AND tablename LIKE 'physio_contract%'`.execute(
				api.owner,
			);
		assert.deepEqual(publication.rows, []);
	});
	it('binds the handoff to an immutable snapshot, finalizes only once and protects the original PDF', async () => {
		const template = await call('POST', templates, content, admin.token);
		assert.equal(template.status, 201);
		const issued = await call('POST', path(), content, admin.token);
		assert.equal(issued.status, 201);
		const { token, contract } = issued.body;
		const edited = { title: 'Neue Fassung', body: 'Anderer Text', revision: 1 };
		assert.equal((await call('POST', templates + '/' + template.body.id, edited, admin.token)).status, 200);
		assert.equal((await call('POST', templates + '/' + template.body.id, edited, admin.token)).status, 409);
		assert.equal((await call('DELETE', templates + '/' + template.body.id, undefined, admin.token)).status, 204);
		const preview = await publicCall('preview', { token });
		assert.equal(preview.body.body, content.body);
		assert.equal(preview.body.patientName, 'Lea Muster');
		assert.equal(preview.headers.get('cache-control'), 'no-store');
		assert.equal((await publicCall('sign', { ...signature, token, consent: false })).status, 400);
		assert.equal((await publicCall('sign', { ...signature, token, strokes: [[{ x: 0.3, y: 0.5 }]] })).status, 400);
		assert.equal(
			(
				await publicCall('sign', {
					...signature,
					token,
					strokes: [
						[
							{ x: 0.3, y: 0.5 },
							{ x: 1.3, y: 0.5 },
						],
					],
				})
			).status,
			400,
		);
		const finishes = await Promise.all([
			publicCall('sign', { ...signature, token }),
			publicCall('sign', { ...signature, token }),
		]);
		assert.deepEqual(finishes.map((x) => x.status).sort(), [200, 404]);
		assert.equal((await publicCall('preview', { token })).status, 404);
		const list = await call('GET', path(), undefined, admin.token);
		assert.equal(list.body.find((c: { id: string }) => c.id === contract.id).status, 'signed');
		const pdfPath = '/physio/contracts/' + contract.id + '/pdf';
		assert.equal((await call('GET', pdfPath, undefined, docsOnly.token)).status, 403);
		assert.equal((await call('GET', pdfPath, undefined, foreign.token)).status, 404);
		const response = await api.app.request(pdfPath, { headers: { Authorization: 'Bearer ' + admin.token } });
		assert.equal(response.status, 200);
		assert.equal(response.headers.get('Content-Type'), 'application/pdf');
		const pdf = Buffer.from(await response.arrayBuffer());
		assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
		const saved = await api.owner
			.selectFrom('physioContracts')
			.select(['sha256', 'id'])
			.where('id', '=', contract.id)
			.executeTakeFirstOrThrow();
		assert.equal(saved.sha256, createHash('sha256').update(pdf).digest('hex'));
		const runtime = { tenantId: admin.tenantId, userId: null };
		await assert.rejects(
			inScope(api.db, runtime, (tx) =>
				tx.updateTable('physioContracts').set({ body: 'Changed' }).where('id', '=', contract.id).execute(),
			),
			/immutable/,
		);
		await assert.rejects(
			inScope(api.db, runtime, (tx) =>
				tx
					.updateTable('physioContracts')
					.set({ pdf: Buffer.from('bad') })
					.where('id', '=', contract.id)
					.execute(),
			),
			/immutable/,
		);
		await assert.rejects(
			inScope(api.db, runtime, (tx) => tx.deleteFrom('physioContracts').where('id', '=', contract.id).execute()),
			/permission denied/,
		);
		assert.deepEqual(
			await inScope(api.db, { tenantId: foreign.tenantId, userId: null }, (tx) =>
				tx.selectFrom('physioContracts').select('id').where('id', '=', contract.id).execute(),
			),
			[],
		);
	});

	it('keeps the original signed record when duplicate patients are merged', async () => {
		const source = personPartyOps({ firstName: 'Sara', lastName: 'Archiv' });
		const keep = personPartyOps({ firstName: 'Sara', lastName: 'Neu' });
		const ops = [
			...source.ops,
			...keep.ops,
			{ op: 'PUT', table: 'party_roles', id: uuid(), data: { party_id: source.id, role: 'patient', status: null } },
		];
		assert.equal((await call('POST', '/sync/write', { ops }, admin.token)).status, 200);
		const issued = await call('POST', '/physio/patients/' + source.id + '/contracts', content, admin.token);
		const { token, contract } = issued.body;
		assert.equal((await publicCall('sign', { ...signature, token })).status, 200);
		assert.equal(
			(await call('POST', '/sync/write', { ops: [{ op: 'DELETE', id: source.id, table: 'parties' }] }, admin.token))
				.status,
			409,
		);
		const merged = await call('POST', '/parties/merge', { keepId: keep.id, mergeId: source.id }, admin.token);
		assert.equal(merged.status, 200);
		const after = await call('GET', '/physio/patients/' + keep.id + '/contracts', undefined, admin.token);
		assert.equal(after.body[0].id, contract.id);
		assert.equal(after.body[0].patientName, 'Sara Archiv');
	});

	it('rejects revoked or expired handoffs and denies signing when the module is withdrawn', async () => {
		const issue = async () => {
			const r = await call('POST', path(), content, admin.token);
			assert.equal(r.status, 201);
			return r.body;
		};
		const first = await issue();
		assert.equal(
			(await call('DELETE', '/physio/contracts/' + first.contract.id + '/signing', undefined, admin.token)).status,
			204,
		);
		assert.equal((await publicCall('sign', { ...signature, token: first.token })).status, 404);
		const second = await issue();
		api.clock.offset += 25 * 60 * 60_000;
		try {
			assert.equal((await publicCall('sign', { ...signature, token: second.token })).status, 404);
		} finally {
			api.clock.offset = 0;
		}
		await api.owner
			.updateTable('tenants')
			.set({ enabledModules: ['finance'] })
			.where('id', '=', admin.tenantId)
			.execute();
		try {
			assert.equal((await publicCall('preview', { token: second.token })).status, 404);
			assert.equal((await publicCall('sign', { ...signature, token: second.token })).status, 404);
		} finally {
			await api.owner
				.updateTable('tenants')
				.set({ enabledModules: ['finance', 'planner', 'mail', 'physio', 'spitex'] })
				.where('id', '=', admin.tenantId)
				.execute();
		}
	});
});
