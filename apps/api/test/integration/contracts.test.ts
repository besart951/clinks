import assert from 'node:assert/strict';
import { versionDto, docxResult } from '@clinks/contracts/contracts';
import { readFile } from 'node:fs/promises';
import { nodeContractAssets } from '@clinks/contract-pdf/node-assets';
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, it, vi } from 'vitest';
import {
	CreateBucketCommand,
	DeleteBucketCommand,
	DeleteObjectsCommand,
	ListObjectVersionsCommand,
	PutBucketVersioningCommand,
} from '@aws-sdk/client-s3';
import { ObjectStore } from '../../src/adapters/documents/s3.ts';
import { uuid } from '../../src/crypto.ts';
import { startApi, type Api } from './harness.ts';
import { personPartyOps } from './fixtures.ts';
import { validateUploadedBasePdf, renderEditorContractPdf } from '@clinks/contract-pdf';

let api: Api,
	admin: Awaited<ReturnType<Api['administrator']>>,
	reader: Awaited<ReturnType<Api['member']>>,
	party: string,
	user: string,
	store: ObjectStore;
const email = 'recipient@example.invalid',
	hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const documentJson = {
	type: 'doc' as const,
	content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Test für {{party.firstName}} in Zürich.' }] }],
};
const patient = { key: 'patient', label: 'Patient', kind: 'external', order: 1, required: true },
	practice = { key: 'practice', label: 'Praxis', kind: 'practice', order: 2, required: true };
const call = (method: string, path: string, body?: unknown, token = admin.token) =>
	api.client().call(method, path, { body, token });
const verifiedCall = (method: string, path: string, proof: string, body?: unknown) =>
	api.client().call(method, path, { body, headers: { Authorization: 'ContractOTP ' + proof } });
const signPath = (url: string) => '/public/contracts/sign/' + url.split('/').at(-1);
const signature = (role: string) => ({
	consent: true,
	place: 'Bern',
	values: { [role]: { kind: 'typed', name: 'Léa' } },
});
function field(key: string) {
	return { id: key, type: 'signature', roleKey: key, label: key, required: true };
}
beforeAll(async () => {
	store = new ObjectStore({
		bucket: 'clinks-contract-test-' + Date.now(),
		endpoint: process.env.S3_TEST_ENDPOINT ?? 'http://unused.invalid',
		region: 'us-east-1',
		pathStyle: true,
		credentials: {
			accessKeyId: process.env.S3_TEST_ACCESS_KEY ?? 'clinks',
			secretAccessKey: process.env.S3_TEST_SECRET_KEY ?? 'clinks-dev-secret',
		},
	});
	if (process.env.S3_TEST_ENDPOINT) {
		await store.client.send(new CreateBucketCommand({ Bucket: store.bucket }));
		await store.client.send(
			new PutBucketVersioningCommand({ Bucket: store.bucket, VersioningConfiguration: { Status: 'Enabled' } }),
		);
	} else {
		const files = new Map<string, Buffer>();
		vi.spyOn(store, 'put').mockImplementation(async (key, bytes) => {
			const v = uuid();
			files.set(key + v, bytes);
			return v;
		});
		vi.spyOn(store, 'read').mockImplementation(async (key, v) => {
			const bytes = files.get(key + v);
			if (!bytes) throw Error('missing object');
			return bytes;
		});
	}
	api = await startApi(undefined, { objects: store });
	admin = await api.administrator('contract-admin@example.invalid', 'Demo');
	user = (await api.tokens.verify(admin.token)).sub;
	reader = await api.member(admin, 'contract-reader@example.invalid', ['contacts.read']);
	const lead = personPartyOps();
	party = lead.id;
	assert.equal((await call('POST', '/sync/write', { ops: lead.ops })).status, 200);
});
afterAll(async () => {
	await api?.stop();
	if (process.env.S3_TEST_ENDPOINT && store) {
		const Bucket = store.bucket;
		const list = await store.client.send(new ListObjectVersionsCommand({ Bucket }));
		const objects = (list.Versions ?? []).flatMap((v) => (v.Key ? [{ Key: v.Key, VersionId: v.VersionId }] : []));
		if (objects.length) await store.client.send(new DeleteObjectsCommand({ Bucket, Delete: { Objects: objects } }));
		await store.client.send(new DeleteBucketCommand({ Bucket }));
	}
	store?.client.destroy();
});
async function createTemplate(
	options: {
		scope?: 'general' | 'physio';
		order?: 'parallel' | 'sequential';
		otp?: boolean;
		overlay?: boolean;
		roles?: (typeof patient)[];
	} = {},
) {
	const input = {
		scope: options.scope ?? 'physio',
		kind: options.overlay ? 'pdf_overlay' : 'editor',
		title: 'Testvertrag',
		requestId: uuid(),
		signingOrder: options.order ?? 'parallel',
		requireOtp: options.otp ?? false,
	};
	const response = await call('POST', '/contracts/templates', input);
	assert.equal(response.status, 201, JSON.stringify(response.body));
	const id = response.body.id;
	assert.equal((await call('POST', '/contracts/templates', input)).body.id, id);
	const roles = options.roles ?? [patient];
	const version = {
		requestId: uuid(),
		documentJson: options.overlay ? null : documentJson,
		signerRoles: roles,
		fields: roles.map((r) => field(r.key)),
	};
	if (!options.overlay) {
		const v = await call('POST', '/contracts/templates/' + id + '/versions', version);
		assert.equal(v.status, 201, JSON.stringify(v.body));
		assert.equal((await call('POST', '/contracts/templates/' + id + '/versions', version)).body.id, v.body.id);
	}
	return { id, version };
}
async function issue(id: string, roles = [patient], extra: object = {}) {
	const input = {
		requestId: uuid(),
		templateId: id,
		partyId: party,
		delivery: 'link',
		signers: roles.map((r) =>
			r.kind === 'external'
				? { roleKey: r.key, signerName: 'Léa', signerEmail: email, partyId: party }
				: { roleKey: r.key, signerName: 'Praxis', userId: user },
		),
		...extra,
	};
	const r = await call('POST', '/contracts', input);
	assert.equal(r.status, 201, JSON.stringify(r.body));
	assert.deepEqual((await call('POST', '/contracts', input)).body, r.body);
	return r.body;
}
it('signs and seals parallel roles using a saved practice signature, auditing and attaching the checked PDF only once', async () => {
	const { id } = await createTemplate({ roles: [patient, practice] });
	assert.equal((await call('PUT', '/account/signature', { signature: { kind: 'typed', name: 'Praxis' } })).status, 204);
	assert.equal((await call('GET', '/account/signature', undefined, reader.token)).body.signature, null);
	const issued = await issue(id, [patient, practice], {
		practiceSignature: { roleKey: 'practice', place: 'Zug', useSavedSignature: true },
	});
	const path = signPath(issued.links[0].url);
	const view = await call('GET', path);
	assert.equal(view.body.state, 'ready');
	assert.match(JSON.stringify(view.body.documentJson), /Lea/);
	assert.equal((await call('POST', path + '/submit', signature('practice'))).status, 400);
	const [one, two] = await Promise.all([
		call('POST', path + '/submit', signature('patient')),
		call('POST', path + '/submit', signature('patient')),
	]);
	assert.equal(one.status, 200, JSON.stringify(one.body));
	assert.deepEqual(one.body, two.body);
	assert.equal(one.body.sealedPdfAvailable, true);
	assert.equal((await call('POST', path + '/submit', { ...signature('patient'), place: 'Genf' })).status, 409);
	const pdf = await api.app.request(path + '/sealed-pdf');
	assert.equal(pdf.status, 200);
	const bytes = new Uint8Array(await pdf.arrayBuffer());
	const checksum = hash(bytes);
	assert.ok((await validateUploadedBasePdf(bytes)).pageCount >= 2);
	const record = await api.owner
		.selectFrom('contracts')
		.selectAll()
		.where('id', '=', issued.id)
		.executeTakeFirstOrThrow();
	assert.equal(checksum, record.sealedPdfSha256);
	assert.equal(record.linkedDocumentId, null);
	const ciphertext = await store.read(record.sealedPdfObjectKey!, record.sealedPdfObjectVersion!);
	assert.notEqual(hash(ciphertext), checksum);
	assert.equal(hash(api.mailer.last(email).attachments![0].content), checksum);
	const detail = (await call('GET', '/contracts/' + issued.id)).body;
	assert.equal(detail.auditEvents.filter((e: { eventType: string }) => e.eventType === 'sealed').length, 1);
	assert.equal((await call('GET', '/contracts/' + issued.id, undefined, reader.token)).status, 404);
});
it('unlocks the next sequential role only after the previous signature, and completes via practice counter-signature', async () => {
	const first = { ...patient, order: 1 },
		second = { ...patient, key: 'witness', order: 2 },
		third = { ...practice, order: 3 };
	const roles = [first, second, third];
	const { id } = await createTemplate({ roles, order: 'sequential' });
	const issued = await issue(id, roles);
	assert.equal(issued.links.length, 1);
	const signer = await api.owner
		.selectFrom('contractSigners')
		.select('id')
		.where('contractId', '=', issued.id)
		.where('roleKey', '=', 'witness')
		.executeTakeFirstOrThrow();
	const path = '/public/contracts/sign/' + api.services.secrets.deriveToken(signer.id, 'contract-sign');
	assert.deepEqual((await call('GET', path)).body, { state: 'waiting' });
	assert.equal((await call('POST', signPath(issued.links[0].url) + '/submit', signature(first.key))).status, 200);
	assert.equal((await call('GET', path)).body.state, 'ready');
	assert.equal((await call('POST', path + '/submit', signature(second.key))).body.sealedPdfAvailable, false);
	const result = await call('POST', '/contracts/' + issued.id + '/practice-sign', {
		roleKey: 'practice',
		...signature('practice'),
	});
	assert.equal(result.body.sealedPdfAvailable, true);
});
it('attaches a signed general contract to its party', async () => {
	const { id } = await createTemplate({ scope: 'general' });
	const issued = await issue(id, [patient], { linkDocument: true });
	const signed = await call('POST', signPath(issued.links[0].url) + '/submit', signature('patient'));
	assert.equal(signed.status, 200, JSON.stringify(signed.body));
	const document = await api.owner
		.selectFrom('contracts')
		.innerJoin('documents', 'documents.id', 'contracts.linkedDocumentId')
		.select('documents.targets')
		.where('contracts.id', '=', issued.id)
		.executeTakeFirstOrThrow();
	assert.deepEqual(document.targets, [{ kind: 'party', id: party }]);
});
it('withholds contract content before OTP, limits guesses and resends, and keeps codes and handoffs out of generic mail', async () => {
	const { id } = await createTemplate({ otp: true });
	const issued = await issue(id);
	const sessionId = uuid();
	const path = signPath(issued.links[0].url);
	assert.deepEqual(
		Object.keys((await call('GET', path)).body).sort(),
		['state', 'otpRequired', 'practiceName', 'title', 'maskedEmail'].sort(),
	);
	assert.equal((await api.app.request(path + '/base-pdf')).status, 403);
	assert.equal((await call('POST', path + '/otp/request')).status, 204);
	const code = api.codeIn(email);
	assert.equal((await call('POST', path + '/otp/request')).status, 429);
	for (let n = 0; n < 5; n++)
		assert.equal((await call('POST', path + '/otp/verify', { code: '000000', sessionId })).status, 400);
	assert.equal((await call('POST', path + '/otp/verify', { code, sessionId })).status, 400);
	api.clock.offset += 61000;
	assert.equal((await call('POST', path + '/otp/request')).status, 204);
	const latest = api.codeIn(email);
	const attempt = { code: latest, sessionId };
	const {
		status,
		body: { proof },
	} = await call('POST', path + '/otp/verify', attempt);
	assert.equal(status, 200);
	assert.equal((await call('POST', path + '/otp/verify', attempt)).body.proof, proof);
	assert.equal((await call('POST', path + '/otp/verify', { code: latest, sessionId: uuid() })).status, 400);
	assert.equal((await verifiedCall('GET', path, proof)).body.state, 'ready');
	assert.equal((await call('GET', path)).body.state, 'otp');
	assert.equal((await call('POST', path + '/submit', signature('patient'))).status, 403);
	assert.equal((await call('POST', path + '/decline', { reason: 'Test' })).status, 403);
	const other = signPath((await issue(id)).links[0].url);
	assert.equal((await verifiedCall('GET', other, proof)).body.state, 'otp');
	const out = await api.owner
		.selectFrom('mailOutbox')
		.select(['textBody', 'htmlBody'])
		.where('recipient', '=', email)
		.execute();
	assert.ok(!JSON.stringify(out).includes(latest));
	assert.ok(!JSON.stringify(out).includes(path.split('/').at(-1)!));
	// Exhausting the signer budget still applies after the individual challenge has expired.
	const challenge = await api.owner
		.selectFrom('auth.contractOtpChallenges')
		.innerJoin('contractSigners', 'contractSigners.id', 'auth.contractOtpChallenges.contractSignerId')
		.selectAll('auth.contractOtpChallenges')
		.where('contractSigners.contractId', '=', issued.id)
		.executeTakeFirstOrThrow();
	await api.owner
		.updateTable('auth.contractOtpChallenges')
		.set({ resendCount: 8, lastSentAt: new Date(challenge.lastSentAt.getTime() - 700000) })
		.where('id', '=', challenge.id)
		.execute();
	assert.equal((await call('POST', path + '/otp/request')).status, 429);
	const reminder = '/contracts/' + issued.id + '/remind';
	assert.equal((await call('POST', reminder)).status, 204);
	assert.equal((await call('POST', reminder)).status, 429);
	assert.equal((await verifiedCall('POST', path + '/decline', proof, { reason: 'Test' })).status, 204);
	assert.equal((await call('GET', path)).status, 404);
	assert.equal((await call('GET', '/contracts/' + issued.id)).body.declineReason, 'Test');
});
it('imports a selected edition only once and freezes issuer terms without permitting identity overrides', async () => {
	const url = '/contracts/templates/seed-starter?locale=de-CH&keys=physio-appointments';
	assert.equal((await call('POST', url, undefined, reader.token)).status, 403);
	assert.equal((await call('POST', url)).body.created, 1);
	assert.equal((await call('POST', url)).body.created, 0);
	const list = await call('GET', '/contracts/templates?scope=physio');
	const matches = list.body.filter((t: { starterKey?: string }) => t.starterKey === 'physio-appointments');
	assert.equal(matches.length, 1);
	const id = matches[0].id;
	const request = {
		templateId: id,
		partyId: party,
		delivery: 'link',
		signers: [{ roleKey: 'recipient', signerName: 'Lea', partyId: party }],
	};
	const terms = { 'terms.price': 'CHF 136', 'terms.contact': 'Praxis Bern', 'booking.cancellationHours': '36' };
	for (const bad of [{}, { ...terms, 'practice.name': 'Fake' }, { ...terms, 'booking.cancellationHours': '200' }]) {
		const response = await call('POST', '/contracts', { ...request, requestId: uuid(), terms: bad });
		assert.equal(response.status, 400, JSON.stringify(response.body));
	}
	const record = await issue(id, [{ ...patient, key: 'recipient' }], { terms });
	const view = await call('GET', signPath(record.links[0].url));
	const snapshot = JSON.stringify(view.body.documentJson);
	assert.match(snapshot, /CHF 136/);
	assert.match(snapshot, /Praxis Bern/);
	assert.doesNotMatch(snapshot, /placeholder|terms.price/);
});
it('archives templates and seeds editable starters idempotently; revocation invalidates open links', async () => {
	assert.ok((await call('POST', '/contracts/templates/seed-starter')).body.created >= 2);
	assert.equal((await call('POST', '/contracts/templates/seed-starter')).body.created, 0);
	const { id } = await createTemplate();
	const issued = await issue(id);
	const target = '/contracts/' + issued.id + '/revoke';
	assert.equal((await call('POST', target)).status, 204);
	assert.equal((await call('POST', target)).status, 204);
	assert.equal((await call('GET', signPath(issued.links[0].url))).status, 404);
	assert.equal((await call('DELETE', '/contracts/templates/' + id)).status, 204);
	assert.ok(!(await call('GET', '/contracts/templates?scope=physio')).body.some((t: { id: string }) => t.id === id));
});
it('serves the original database-archived PDF to authorized staff through the shared contract route', async () => {
	const bytes = await renderEditorContractPdf(
		{ documentJson, title: 'Archiv', locale: 'de-CH', fields: [] },
		await nodeContractAssets(),
	);
	const id = uuid();
	await api.owner
		.insertInto('contracts')
		.values({
			id,
			tenantId: admin.tenantId,
			partyId: party,
			title: 'Archiv',
			scope: 'physio',
			kind: 'editor',
			locale: 'de-CH',
			snapshotJson: documentJson,
			fieldsSnapshot: '[]',
			status: 'signed',
			completedAt: new Date(),
			expiresAt: new Date(),
			archivedPdfBytes: Buffer.from(bytes),
			sealedPdfObjectKey: 'db:' + id,
			sealedPdfSha256: hash(bytes),
		})
		.execute();
	const path = '/contracts/' + id + '/pdf';
	const fetchPdf = (token: string) => api.app.request(path, { headers: { Authorization: 'Bearer ' + token } });
	assert.equal((await fetchPdf(reader.token)).status, 404);
	const response = await fetchPdf(admin.token);
	assert.equal(response.status, 200);
	assert.equal(response.headers.get('content-type'), 'application/pdf');
	assert.deepEqual(new Uint8Array(await response.arrayBuffer()), new Uint8Array(bytes));
});
it('pins the uploaded overlay version and checks OTP before serving its sanitized PDF bytes', async () => {
	const { id, version } = await createTemplate({ overlay: true, otp: true });
	const base = await renderEditorContractPdf(
		{ documentJson, title: 'Overlay', locale: 'de-CH', fields: [] },
		await nodeContractAssets(),
	);
	const metadata = {
		...version,
		fields: [{ ...field('patient'), overlay: { pageIndex: 0, xPct: 12, yPct: 40, widthPct: 48, heightPct: 16 } }],
	};
	async function upload(bytes: Uint8Array) {
		const data = new FormData();
		data.set('metadata', JSON.stringify(metadata));
		data.set('file', new File([new Uint8Array(bytes)], 'sample.pdf', { type: 'application/pdf' }));
		return api.app.request('/contracts/templates/' + id + '/versions', {
			method: 'POST',
			headers: { Authorization: 'Bearer ' + admin.token },
			body: data,
		});
	}
	assert.equal((await upload(Uint8Array.of(1, 2, 3))).status, 422);
	const response = await upload(base);
	assert.equal(response.status, 201, await response.clone().text());
	const v = versionDto.parse(await response.json());
	assert.equal(versionDto.parse(await (await upload(base)).json()).id, v.id);
	const source = await api.app.request('/contracts/templates/' + id + '/versions/' + v.id + '/base-pdf', {
		headers: { Authorization: 'Bearer ' + admin.token },
	});
	assert.equal(hash(new Uint8Array(await source.arrayBuffer())), v.basePdfSha256);
	const link = signPath((await issue(id)).links[0].url);
	assert.equal((await api.app.request(link + '/base-pdf')).status, 403);
	assert.equal((await call('POST', link + '/otp/request')).status, 204);
	const {
		body: { proof },
	} = await call('POST', link + '/otp/verify', { code: api.codeIn(email), sessionId: uuid() });
	const headers = { Authorization: 'ContractOTP ' + proof };
	assert.equal((await api.app.request(link + '/base-pdf')).status, 403);
	assert.equal(
		hash(new Uint8Array(await (await api.app.request(link + '/base-pdf', { headers })).arrayBuffer())),
		v.basePdfSha256,
	);
	const result = await verifiedCall('POST', link + '/submit', proof, signature('patient'));
	assert.equal(result.body.sealedPdfAvailable, true);
	assert.deepEqual((await verifiedCall('POST', link + '/submit', proof, signature('patient'))).body, result.body);
	assert.equal((await api.app.request(link + '/sealed-pdf')).status, 403);
	assert.equal((await api.app.request(link + '/sealed-pdf', { headers })).status, 200);
	const offset = api.clock.offset;
	try {
		api.clock.offset += 2 * 60 * 60 * 1000 + 1;
		assert.equal((await verifiedCall('GET', link, proof)).body.state, 'otp');
		assert.equal((await call('POST', link + '/otp/request')).status, 204);
		const { body: renewed } = await call('POST', link + '/otp/verify', { code: api.codeIn(email), sessionId: uuid() });
		assert.equal((await verifiedCall('GET', link, renewed.proof)).body.state, 'signed');
	} finally {
		api.clock.offset = offset;
	}
});
it('imports Word via raw upload and rejects invalid archives, empty requests and readers', async () => {
	const type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
	const upload = (body: Uint8Array<ArrayBuffer>, token = admin.token) =>
		api.app.request('/contracts/templates/import-docx', {
			method: 'POST',
			headers: { Authorization: 'Bearer ' + token, 'Content-Type': type },
			body,
		});
	const doc = await readFile(new URL('./fixtures/contract-import.docx', import.meta.url));
	const result = await upload(new Uint8Array(doc));
	assert.equal(result.status, 200, await result.clone().text());
	assert.match(JSON.stringify(docxResult.parse(await result.json()).documentJson), /Prüfvertrag/);
	assert.equal((await upload(Uint8Array.of(1))).status, 422);
	assert.equal((await upload(new Uint8Array(doc), reader.token)).status, 403);
	assert.equal((await call('GET', '/contracts?scope=physio&partyId=' + uuid())).status, 404);
});
it('binds a version request to one template and rejects unknown field links before publication', async () => {
	const { id, version } = await createTemplate();
	const other = await createTemplate();
	const path = '/contracts/templates/' + id;
	const publish = path + '/versions';
	assert.equal((await call('POST', '/contracts/templates/' + other.id + '/versions', version)).status, 409);
	const broken = {
		...version,
		requestId: uuid(),
		documentJson: {
			type: 'doc',
			content: [{ type: 'paragraph', content: [{ type: 'contractField', attrs: { id: 'missing' } }] }],
		},
	};
	assert.equal((await call('POST', publish, broken)).status, 400);
	const current = await call('GET', path);
	assert.equal(current.body.currentVersionNumber, 1);
	assert.equal((await call('POST', publish, { ...version, requestId: broken.requestId })).body.versionNumber, 2);
	assert.equal((await call('DELETE', path)).status, 204);
	assert.equal((await call('POST', publish, version)).status, 409);
});

it('retains OTP, signing order and terms when patching only a title, including retries', async () => {
	const settings = {
		scope: 'physio',
		kind: 'editor',
		title: 'Original',
		description: 'Bestehende Bedingungen',
		requireOtp: true,
		signingOrder: 'sequential',
		locale: 'en-US',
		defaultExpiryHours: 42,
		allowRecipientDecline: false,
		requestId: uuid(),
	};
	const created = await call('POST', '/contracts/templates', settings);
	assert.equal(created.status, 201, JSON.stringify(created.body));
	const path = '/contracts/templates/' + created.body.id;
	const patch = { revision: created.body.revision, title: 'Angepasst' };
	const updated = await call('PATCH', path, patch);
	assert.equal(updated.status, 200, JSON.stringify(updated.body));
	const expected = { ...created.body, title: patch.title, revision: created.body.revision + 1 };
	assert.deepEqual(updated.body, expected);
	assert.deepEqual((await call('PATCH', path, patch)).body, expected);
	const current = (await call('GET', path)).body;
	assert.equal(current.requireOtp, true);
	assert.equal(current.signingOrder, 'sequential');
	const changed = await call('PATCH', path, { requireOtp: false, revision: expected.revision });
	assert.deepEqual(changed.body, { ...expected, requireOtp: false, revision: expected.revision + 1 });
	assert.equal((await call('PATCH', path, patch)).status, 409);
});

it('freezes editor overrides, logo and version at issue, and accepts metadata and signing retries', async () => {
	const png =
		'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
	const { id } = await createTemplate();
	const template = '/contracts/templates/' + id;
	const previous = (await call('GET', template)).body;
	const patch = { title: 'Vereinbarung', revision: previous.revision };
	const updated = await call('PATCH', template, patch);
	assert.equal(updated.status, 200, JSON.stringify(updated.body));
	assert.equal((await call('PATCH', template, patch)).body.revision, updated.body.revision);
	assert.equal((await call('PATCH', template, { ...patch, title: 'Conflicting' })).status, 409);
	await api.owner.updateTable('tenants').set({ logoDataUrl: png }).where('id', '=', admin.tenantId).execute();
	const override = {
		...documentJson,
		attrs: { header: 'Praxis Bern', margin: 36, footer: false, showLogo: true },
		content: [
			{
				type: 'paragraph',
				content: [
					{ type: 'text', text: 'Individuelle Vereinbarung mit {{party.firstName}}.' },
					{ type: 'contractField', attrs: { id: 'patient' } },
				],
			},
		],
	};
	const issued = await issue(id, [patient], { documentJsonOverride: override });
	await api.owner.updateTable('tenants').set({ logoDataUrl: null }).where('id', '=', admin.tenantId).execute();
	const row = await api.owner
		.selectFrom('contracts')
		.select(['snapshotJson', 'practiceLogoDataUrl'])
		.where('id', '=', issued.id)
		.executeTakeFirstOrThrow();
	assert.equal(row.practiceLogoDataUrl, png);
	assert.equal(row.snapshotJson?.attrs?.header, 'Praxis Bern');
	assert.match(JSON.stringify(row.snapshotJson), /Individuelle Vereinbarung mit Lea/);
	assert.equal(
		(await call('POST', signPath(issued.links[0].url) + '/submit', signature('patient'))).body.sealedPdfAvailable,
		true,
	);
});
it('limits the profile to the caller’s own HR records even for administrators, independent of directory permissions', async () => {
	const employee = await api.member(admin, 'hr-employee@example.invalid', []);
	const person = await api.owner
		.selectFrom('employee_facets')
		.select('partyId')
		.where('userId', '=', (await api.tokens.verify(employee.token)).sub)
		.executeTakeFirstOrThrow();
	const manager = await api.owner
		.selectFrom('employee_facets')
		.select('partyId')
		.where('userId', '=', user)
		.executeTakeFirstOrThrow();
	const template = await call('POST', '/contracts/templates', {
		scope: 'hr',
		kind: 'editor',
		title: 'Personalvertrag',
	});
	assert.equal(template.status, 201, JSON.stringify(template.body));
	const v = await call('POST', '/contracts/templates/' + template.body.id + '/versions', {
		documentJson,
		fields: [field('patient')],
		signerRoles: [patient],
	});
	assert.equal(v.status, 201, JSON.stringify(v.body));
	for (const p of [person, manager]) await issue(template.body.id, [patient], { partyId: p.partyId });
	const url = '/contracts?scope=hr&mine=true';
	for (const [viewer, p] of [
		[employee.token, person.partyId],
		[admin.token, manager.partyId],
	]) {
		const mine = await call('GET', url, undefined, viewer);
		assert.equal(mine.status, 200);
		assert.deepEqual(
			mine.body.map((c: { partyId: string }) => c.partyId),
			[p],
		);
	}
	assert.equal((await call('GET', '/contracts?mine=true&scope=physio')).status, 400);
});

it('validates all signer identities in the issuing tenant before consuming the request', async () => {
	const { id } = await createTemplate({ roles: [patient, practice] });
	const other = await api.administrator('other-contract-admin@example.invalid', 'Other');
	const otherUser = (await api.tokens.verify(other.token)).sub;
	const foreign = personPartyOps();
	assert.equal((await call('POST', '/sync/write', { ops: foreign.ops }, other.token)).status, 200);
	const guest = { roleKey: patient.key, signerName: 'Léa', partyId: party };
	const staff = { roleKey: practice.key, signerName: 'Praxis', userId: user, signerEmail: 'wrong@example.invalid' };
	const requestId = uuid();
	const request = { requestId, templateId: id, partyId: party, delivery: 'link' };
	for (const signers of [
		[guest, staff, guest],
		[guest, staff, { ...guest, roleKey: 'unknown' }],
		[guest],
		[{ ...guest, userId: user }, staff],
		[guest, { ...staff, userId: otherUser }],
		[{ ...guest, partyId: foreign.id }, staff],
	]) {
		const result = await call('POST', '/contracts', { ...request, signers });
		assert.equal(result.status, 400, JSON.stringify(result.body));
	}
	const signers = [staff, guest];
	assert.equal((await call('POST', '/contracts', { ...request, signers, linkDocument: true })).status, 400);
	const contract = await issue(id, [patient, practice], { requestId, signers });
	const detail = await call('GET', '/contracts/' + contract.id);
	assert.equal(detail.status, 200);
	assert.equal(
		detail.body.signers.find((s: { roleKey: string }) => s.roleKey === practice.key).signerEmail,
		'contract-admin@example.invalid',
	);
	assert.equal(contract.links.length, 1);
});

it('publishes exactly one competing version from a revision and returns its original receipt on retry', async () => {
	const { id, version } = await createTemplate();
	const path = '/contracts/templates/' + id;
	const { body: before } = await call('GET', path);
	const requests = [uuid(), uuid()].map((requestId) => ({ ...version, requestId, expectedRevision: before.revision }));
	const results = await Promise.all(requests.map((input) => call('POST', path + '/versions', input)));
	assert.deepEqual(results.map((result) => result.status).sort(), [201, 409]);
	const winner = results.findIndex((result) => result.status === 201);
	const retry = await call('POST', path + '/versions', requests[winner]);
	assert.equal(retry.body.id, results[winner].body.id);
	const { body: current } = await call('GET', path);
	assert.equal(current.currentVersionNumber, 2);
	assert.equal(current.revision, before.revision + 1);
});
