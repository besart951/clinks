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
const creation = () => ({ ...content, requestId: uuid() });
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
		assert.equal((await call('POST', path(), creation(), docsOnly.token)).status, 403);
		assert.equal((await call('POST', path(), creation(), foreign.token)).status, 404);
		const other = personPartyOps();
		assert.equal((await call('POST', '/sync/write', { ops: other.ops }, admin.token)).status, 200);
		assert.equal(
			(await call('POST', '/physio/patients/' + other.id + '/contracts', creation(), admin.token)).status,
			404,
		);
		const publication =
			await sql`SELECT tablename FROM pg_publication_tables WHERE pubname='powersync' AND tablename LIKE 'contract%'`.execute(
				api.owner,
			);
		assert.deepEqual(publication.rows, []);
	});
	it('serializes staff retries, keeps one signing link and audits each transition once', async () => {
		const input = creation();
		const [first, retry] = await Promise.all([
			call('POST', path(), input, admin.token),
			call('POST', path(), input, admin.token),
		]);
		assert.equal(first.status, 201);
		assert.equal(retry.status, 201);
		assert.deepEqual(retry.body, first.body);
		assert.equal((await call('POST', path(), { ...input, title: 'Andere Fassung' }, admin.token)).status, 409);
		const { id } = first.body.contract;
		const href = '/physio/contracts/' + id + '/signing';
		assert.equal((await call('DELETE', href, undefined, foreign.token)).status, 404);
		assert.equal((await call('POST', path(), input, docsOnly.token)).status, 403);
		const [one, two] = await Promise.all([
			call('DELETE', href, undefined, admin.token),
			call('DELETE', href, undefined, admin.token),
		]);
		assert.deepEqual([one.status, two.status], [204, 204]);
		assert.equal((await call('POST', path(), input, admin.token)).status, 409);
		const links = await api.owner
			.selectFrom('auth.oneTimeTokens')
			.select('id')
			.where('contractSignerId', '=', id)
			.execute();
		assert.equal(links.length, 1);
		const events = await api.owner
			.selectFrom('audit')
			.select('action')
			.where('target', '=', id)
			.orderBy('action')
			.execute();
		assert.deepEqual(
			events.map((event) => event.action),
			['physio.contract_issued', 'physio.contract_revoked'],
		);
	});

	it('scopes creation receipts to the actor and tenant, and keeps removed templates removed', async () => {
		const input = creation();
		const [one, two] = await Promise.all([
			call('POST', templates, input, admin.token),
			call('POST', templates, input, admin.token),
		]);
		assert.equal(one.status, 201);
		assert.equal(two.status, 201);
		assert.deepEqual(one.body, two.body);
		const another = await call('POST', templates, input, foreign.token);
		assert.equal(another.status, 201);
		assert.notEqual(another.body.id, one.body.id);
		const coworker = await api.member(admin, 'clinical-c@example.ch', ['physio.read', 'physio.write']);
		const own = await call('POST', templates, input, coworker.token);
		assert.equal(own.status, 201);
		assert.notEqual(own.body.id, one.body.id);
		assert.equal((await call('POST', templates, { ...input, body: 'Anders' }, admin.token)).status, 409);
		const resource = templates + '/' + one.body.id;
		assert.equal((await call('DELETE', resource, undefined, admin.token)).status, 204);
		assert.equal((await call('DELETE', resource, undefined, admin.token)).status, 204);
		assert.equal((await call('POST', templates, input, admin.token)).status, 409);
		assert.equal(
			(await call('GET', templates, undefined, admin.token)).body.some((t: { id: string }) => t.id === one.body.id),
			false,
		);
		const invisible = await inScope(
			api.db,
			{ tenantId: foreign.tenantId, userId: (await api.tokens.verify(foreign.token)).sub },
			(tx) => tx.selectFrom('auth.contractRequests').select('id').where('id', '=', one.body.id).execute(),
		);
		assert.deepEqual(invisible, []);
	});

	it('binds the handoff to an immutable snapshot, finalizes only once and protects the original PDF', async () => {
		const template = await call('POST', templates, creation(), admin.token);
		assert.equal(template.status, 201);
		const issued = await call('POST', path(), creation(), admin.token);
		assert.equal(issued.status, 201);
		const { token, contract } = issued.body;
		const edited = { title: 'Neue Fassung', body: 'Anderer Text', revision: 1 };
		assert.equal((await call('POST', templates + '/' + template.body.id, edited, admin.token)).status, 200);
		assert.equal((await call('POST', templates + '/' + template.body.id, edited, admin.token)).status, 200);
		assert.equal(
			(await call('POST', templates + '/' + template.body.id, { ...edited, body: 'Konflikt' }, admin.token)).status,
			409,
		);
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
		assert.deepEqual(
			finishes.map((x) => x.status),
			[200, 200],
		);
		assert.equal(typeof finishes[0].body.signedAt, 'string');
		assert.deepEqual(finishes[0].body, finishes[1].body);
		const retried = await publicCall('sign', { ...signature, token });
		assert.equal(retried.status, 200);
		assert.deepEqual(retried.body, finishes[0].body);
		for (const change of [
			{ place: 'Zürich' },
			{ signerName: 'Andere Person' },
			{
				strokes: [
					[
						{ x: 0, y: 0.5 },
						{ x: 0.4, y: 0.8 },
					],
				],
			},
		]) {
			assert.equal((await publicCall('sign', { ...signature, token, ...change })).status, 404);
		}
		api.clock.offset += 25 * 60 * 60_000;
		try {
			assert.equal((await publicCall('sign', { ...signature, token })).status, 404);
		} finally {
			api.clock.offset = 0;
		}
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
			.selectFrom('contracts')
			.select(['sealedPdfSha256 as sha256', 'revision'])
			.where('id', '=', contract.id)
			.executeTakeFirstOrThrow();
		assert.equal(saved.sha256, createHash('sha256').update(pdf).digest('hex'));
		assert.equal(saved.revision, 2);
		const signedEvents = await api.owner
			.selectFrom('audit')
			.select('meta')
			.where('action', '=', 'physio.contract_signed')
			.where('target', '=', contract.id)
			.execute();
		assert.deepEqual(signedEvents, [{ meta: { sha256: saved.sha256 } }]);
		const runtime = { tenantId: admin.tenantId, userId: null };
		await assert.rejects(
			inScope(api.db, runtime, (tx) =>
				tx
					.updateTable('contracts')
					.set({ snapshotJson: { type: 'doc' } })
					.where('id', '=', contract.id)
					.execute(),
			),
			/immutable/,
		);
		await assert.rejects(
			inScope(api.db, runtime, (tx) =>
				tx
					.updateTable('contracts')
					.set({ archivedPdfBytes: Buffer.from('bad') })
					.where('id', '=', contract.id)
					.execute(),
			),
			/immutable/,
		);
		await assert.rejects(
			inScope(api.db, runtime, (tx) => tx.deleteFrom('contracts').where('id', '=', contract.id).execute()),
			/permission denied/,
		);
		assert.deepEqual(
			await inScope(api.db, { tenantId: foreign.tenantId, userId: null }, (tx) =>
				tx.selectFrom('contracts').select('id').where('id', '=', contract.id).execute(),
			),
			[],
		);
	});

	it('acknowledges only the winning signature when different submissions race', async () => {
		const issued = await call('POST', path(), { ...content, requestId: uuid() }, admin.token);
		assert.equal(issued.status, 201);
		const submissions = ['Bern', 'Genf'].map((place) => ({ ...signature, token: issued.body.token, place }));
		const results = await Promise.all(submissions.map((body) => publicCall('sign', body)));
		assert.deepEqual(results.map(({ status }) => status).sort(), [200, 404]);
		for (const [index, body] of submissions.entries()) {
			const retry = await publicCall('sign', body);
			assert.equal(retry.status, results[index].status);
			if (retry.status === 200) assert.deepEqual(retry.body, results[index].body);
		}
	});

	it('commits one terminal audit and never reissues a link when signing races revocation', async () => {
		const input = creation();
		const issued = await call('POST', path(), input, admin.token);
		assert.equal(issued.status, 201);
		const { contract, token } = issued.body;
		const href = '/physio/contracts/' + contract.id + '/signing';
		const [signed, revoked] = await Promise.all([
			publicCall('sign', { ...signature, token }),
			call('DELETE', href, undefined, admin.token),
		]);
		const winner = signed.status === 200 ? 'signed' : 'revoked';
		assert.deepEqual([signed.status, revoked.status], winner === 'signed' ? [200, 404] : [404, 204]);
		assert.equal((await call('POST', path(), input, admin.token)).status, 409);
		const events = await api.owner
			.selectFrom('audit')
			.select('action')
			.where('target', '=', contract.id)
			.orderBy('action')
			.execute();
		assert.deepEqual(
			events.map((row) => row.action),
			['physio.contract_issued', 'physio.contract_' + winner],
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
		const issued = await call('POST', '/physio/patients/' + source.id + '/contracts', creation(), admin.token);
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
			const r = await call('POST', path(), creation(), admin.token);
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
