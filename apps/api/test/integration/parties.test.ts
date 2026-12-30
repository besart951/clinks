import assert from 'node:assert/strict';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { bundleFor } from '@clinks/i18n-types/catalog';
import { hashSecret, uuid } from '../../src/crypto.ts';
import { invoiceRow, personPartyOps } from './fixtures.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
let admin: Awaited<ReturnType<Api['administrator']>>;

beforeAll(async () => {
	api = await startApi();
	admin = await api.administrator('parties-admin@example.ch', 'Praxis Komposition AG');
});

afterAll(async () => {
	await api?.stop();
});

function write(ops: unknown[], token = admin.token) {
	return api.client().call('POST', '/sync/write', { token, body: { ops } });
}

function call(method: string, path: string, body?: unknown, token = admin.token) {
	return admin.browser.call(method, path, { token, body });
}

describe('parties: merge, single-primary demotion, dual roles and facets', () => {
	it('validates Swiss identifiers when applying facet patches on the API', async () => {
		const party = personPartyOps();
		const payerId = uuid(),
			referrerId = uuid();
		assert.equal(
			(
				await write([
					...party.ops,
					...['payer', 'referrer'].map((role) => ({
						op: 'PUT',
						table: 'party_roles',
						id: uuid(),
						data: { party_id: party.id, role, status: null },
					})),
					{
						op: 'PUT',
						table: 'finance_facets',
						id: payerId,
						data: {
							party_id: party.id,
							debtor_number: '',
							creditor_number: '',
							iban: 'CH9300762011623852957',
							payment_term_days: 30,
							vat_number: 'CHE-123.456.789 MWST',
							billing_mode: null,
						},
					},
					{
						op: 'PUT',
						table: 'referrer_facets',
						id: referrerId,
						data: {
							party_id: party.id,
							gln_number: '7601000000002',
							zsr_number: 'A123456',
							specialty: '',
							institution: '',
						},
					},
				])
			).status,
			200,
		);
		for (const [table, id, key, field] of [
			['finance_facets', payerId, 'iban', 'iban'],
			['finance_facets', payerId, 'vat_number', 'vatNumber'],
			['referrer_facets', referrerId, 'gln_number', 'glnNumber'],
			['referrer_facets', referrerId, 'zsr_number', 'zsrNumber'],
		]) {
			const res = await write([{ op: 'PATCH', table, id, data: { [key]: 'bad' } }]);
			assert.equal(res.status, 400);
			assert.equal(res.body.error.fields[field], bundleFor('de-CH').get('error.ws.facet.' + key));
		}
		// Both identifiers were free text before validation. Repair one while preserving the other.
		await api.owner
			.updateTable('finance_facets')
			.set({ iban: 'legacy iban', vatNumber: 'legacy vat' })
			.where('id', '=', payerId)
			.execute();
		assert.equal(
			(await write([{ op: 'PATCH', table: 'finance_facets', id: payerId, data: { iban: 'CH9300762011623852957' } }]))
				.status,
			200,
		);
		assert.deepEqual(
			await api.owner
				.selectFrom('finance_facets')
				.select(['iban', 'vatNumber'])
				.where('id', '=', payerId)
				.executeTakeFirstOrThrow(),
			{ iban: 'CH9300762011623852957', vatNumber: 'legacy vat' },
		);
	});

	it('atomically merges two person parties across roles, endpoints, facets, links and clinical records', async () => {
		const adminUser = await api.owner
			.selectFrom('users')
			.select('id')
			.where('email', '=', 'parties-admin@example.ch')
			.executeTakeFirstOrThrow();

		const orgId = uuid();
		const keep = personPartyOps({ firstName: 'Anna', lastName: 'Meier', email: 'anna@example.ch' });
		const merge = personPartyOps({
			firstName: 'Anna',
			lastName: 'Meier-Roth',
			email: 'Anna@Example.ch',
			address: { street: 'Nebenweg', houseNumber: '7', zip: '4000', city: 'Basel' },
		});

		const empKeep = uuid();
		const empMergeDup = uuid();
		const workPoint = uuid();
		const workAddress = uuid();
		const docId = uuid();
		const commentId = uuid();
		const physioNoteId = uuid();
		const spitexNoteId = uuid();
		const needId = uuid();
		const apptId = uuid();
		const invId = uuid();
		const taskId = uuid();

		const res = await write([
			{ op: 'PUT', table: 'parties', id: orgId, data: { kind: 'organization', display_name: 'Krankenkasse AG' } },
			{
				op: 'PUT',
				table: 'party_organizations',
				id: orgId,
				data: {
					party_id: orgId,
					name: 'Krankenkasse AG',
					legal_form: 'AG',
					uid_number: '',
					vat_number: '',
					industry: 'insurance',
				},
			},
			...keep.ops,
			...merge.ops,
			{
				op: 'PUT',
				table: 'party_contact_points',
				id: uuid(),
				data: {
					party_id: merge.id,
					channel: 'email',
					context: 'private',
					employment_id: null,
					value: 'anna.zweit@example.ch',
					label: 'Zweitadresse',
					is_primary: 1,
				},
			},
			{
				op: 'PUT',
				table: 'party_employments',
				id: empKeep,
				data: {
					person_party_id: keep.id,
					organization_party_id: orgId,
					role_title: 'Beraterin',
					department: '',
					start_date: '2020-01-01',
					end_date: null,
					is_primary: 1,
				},
			},
			{
				op: 'PUT',
				table: 'party_employments',
				id: empMergeDup,
				data: {
					person_party_id: merge.id,
					organization_party_id: orgId,
					role_title: 'Beraterin',
					department: '',
					start_date: '2021-01-01',
					end_date: null,
					is_primary: 1,
				},
			},
			{
				op: 'PUT',
				table: 'party_contact_points',
				id: workPoint,
				data: {
					party_id: merge.id,
					channel: 'phone',
					context: 'business',
					employment_id: empMergeDup,
					value: '032 555 22 11',
					label: 'Direktwahl',
					is_primary: 1,
				},
			},
			{
				op: 'PUT',
				table: 'party_addresses',
				id: workAddress,
				data: {
					party_id: merge.id,
					context: 'business',
					employment_id: empMergeDup,
					street: 'High Street',
					house_number: '5',
					zip: 'SW1A 2AA',
					city: 'London',
					country: 'GB',
					extra: 'c/o Desk',
					is_primary: 1,
				},
			},
			{
				op: 'PUT',
				table: 'party_roles',
				id: uuid(),
				data: { party_id: keep.id, role: 'client', status: 'active' },
			},
			{
				op: 'PUT',
				table: 'client_facets',
				id: uuid(),
				data: {
					party_id: keep.id,
					status: 'active',
					ahv_number: '756.1111.2222.33',
					insurance_number: '',
					billing_mode: 'tiers_payant',
					care_level: 'C',
					klv_note: '',
					region: 'Bern',
				},
			},
			{ op: 'PUT', table: 'party_roles', id: uuid(), data: { party_id: merge.id, role: 'patient' } },
			{
				op: 'PUT',
				table: 'patient_facets',
				id: uuid(),
				data: {
					party_id: merge.id,
					ahv_number: '756.1111.2222.33',
					insurance_number: '998877',
					billing_mode: 'tiers_garant',
					referral_note: 'Knie rechts',
				},
			},
			// Duplicate link to insurer + self-link that must be dropped after merge
			{
				op: 'PUT',
				table: 'party_links',
				id: uuid(),
				data: { party_id: keep.id, linked_party_id: orgId, kind: 'insurer', role: 'client', note: '' },
			},
			{
				op: 'PUT',
				table: 'party_links',
				id: uuid(),
				data: { party_id: merge.id, linked_party_id: orgId, kind: 'insurer', role: 'client', note: 'dupliziert' },
			},
			{
				op: 'PUT',
				table: 'party_links',
				id: uuid(),
				data: { party_id: keep.id, linked_party_id: merge.id, kind: 'relative', role: null, note: 'selbst' },
			},
			// Referencing records on `merge.id`
			{
				op: 'PUT',
				table: 'appointments',
				id: apptId,
				data: {
					title: 'Physio',
					kind: 'physio',
					status: 'planned',
					party_id: merge.id,
					starts_at: '2027-01-10T09:00:00.000Z',
					ends_at: '2027-01-10T10:00:00.000Z',
					location: '',
					notes: '',
				},
			},
			{ op: 'PUT', table: 'invoices', id: invId, data: invoiceRow(merge.id) },
			{
				op: 'PUT',
				table: 'tasks',
				id: taskId,
				data: {
					title: 'Rückruf',
					description: '',
					status: 'todo',
					priority: 'medium',
					assignee_ids: '[]',
					due_date: null,
					labels: '[]',
					sort_order: 1,
					party_id: merge.id,
					checklist: '[]',
				},
			},
			{
				op: 'PUT',
				table: 'physio_notes',
				id: physioNoteId,
				data: {
					kind: 'physio',
					party_id: merge.id,
					appointment_id: apptId,
					date: '2027-01-10',
					author_id: adminUser.id,
					subjective: 'S',
					objective: 'O',
					assessment: 'A',
					plan: 'P',
				},
			},
			{
				op: 'PUT',
				table: 'spitex_notes',
				id: spitexNoteId,
				data: {
					kind: 'spitex',
					party_id: merge.id,
					appointment_id: null,
					date: '2027-01-10',
					author_id: adminUser.id,
					subjective: 'S2',
					objective: '',
					assessment: '',
					plan: '',
				},
			},
			{
				op: 'PUT',
				table: 'spitex_visit_needs',
				id: needId,
				data: {
					party_id: merge.id,
					title: 'Montagsbesuch',
					notes: '',
					starts_on: '2027-02-01',
					ends_on: '2027-02-08',
					weekdays: '[1]',
					start_time: '09:00',
					duration_minutes: 30,
				},
			},
			{
				op: 'PUT',
				table: 'contact_comments',
				id: commentId,
				data: {
					target: JSON.stringify({ kind: 'party', id: merge.id }),
					author_id: adminUser.id,
					body: 'Hallo',
					mentions: '[]',
				},
			},
			{
				op: 'PUT',
				table: 'documents',
				id: docId,
				data: {
					name: 'Verordnung.pdf',
					folder_id: null,
					mime_type: 'application/pdf',
					size: 8,
					data_url: 'data:application/pdf;base64,JVBERi1hYmM=',
					targets: JSON.stringify([
						{ kind: 'party', id: keep.id },
						{ kind: 'party', id: merge.id },
					]),
					uploaded_by: adminUser.id,
				},
			},
		]);
		assert.equal(res.status, 200, JSON.stringify(res.body));

		// Self-merge is rejected cleanly.
		assert.equal((await call('POST', '/parties/merge', { keepId: keep.id, mergeId: keep.id })).status, 400);
		// Person vs organization kind mismatch is rejected cleanly.
		assert.equal((await call('POST', '/parties/merge', { keepId: keep.id, mergeId: orgId })).status, 400);
		// Caller without `physio.write` cannot merge a party holding a `patient` role/facet.
		const officeOnly = await api.member(admin, 'merge-office@example.ch', [
			'contacts.read',
			'contacts.write',
			'spitex.read',
			'spitex.write',
		]);
		assert.equal(
			(await call('POST', '/parties/merge', { keepId: keep.id, mergeId: merge.id }, officeOnly.token)).status,
			403,
		);

		assert.equal(
			(
				await call('POST', `/parties/${merge.id}/newsletter`, {
					status: 'subscribed',
					email: 'anna.zweit@example.ch',
					note: 'Am Empfang bestätigt',
				})
			).status,
			204,
		);
		const mediaIdentity = {
			tenantId: admin.tenantId,
			scope: 'physio' as const,
			partyId: merge.id,
			email: 'anna@example.ch',
		};
		const viewerId = uuid(),
			ticketId = uuid();
		await api.owner
			.insertInto('auth.mediaViewers')
			.values({ ...mediaIdentity, id: viewerId, verifiedAt: new Date(), userId: null })
			.execute();
		await api.owner
			.insertInto('auth.mediaViewerTickets')
			.values({
				...mediaIdentity,
				id: ticketId,
				purpose: 'invite',
				parentId: null,
				usedAt: null,
				expiresAt: new Date(Date.now() + 60000),
				digest: hashSecret(uuid()),
			})
			.execute();
		// Admin merges atomically.
		const merged = await call('POST', '/parties/merge', { keepId: keep.id, mergeId: merge.id });
		assert.equal(merged.status, 200, JSON.stringify(merged.body));
		assert.deepEqual(merged.body, { partyId: keep.id, mergedId: merge.id });

		for (const [table, id] of [
			['auth.mediaViewers', viewerId],
			['auth.mediaViewerTickets', ticketId],
		] as const)
			assert.equal(
				(await api.owner.selectFrom(table).select('partyId').where('id', '=', id).executeTakeFirstOrThrow()).partyId,
				keep.id,
			);
		const proof = await api.owner
			.selectFrom('newsletterConsents')
			.select(['email', 'status'])
			.where('partyId', '=', keep.id)
			.execute();
		assert.deepEqual(proof, [{ email: 'anna.zweit@example.ch', status: 'subscribed' }]);
		// Merged party is gone; keep now holds both client + patient roles & facets and deduplicated links/points.
		assert.equal(
			await api.owner.selectFrom('parties').select('id').where('id', '=', merge.id).executeTakeFirst(),
			undefined,
		);
		const roles = await api.owner.selectFrom('party_roles').select('role').where('partyId', '=', keep.id).execute();
		assert.deepEqual(roles.map((r) => r.role).sort(), ['client', 'patient']);

		const points = await api.owner
			.selectFrom('party_contact_points')
			.select(['value', 'isPrimary', 'employmentId', 'channel'])
			.where('partyId', '=', keep.id)
			.execute();
		assert.equal(points.length, 3);
		assert.equal(points.find((p) => p.channel === 'phone')?.employmentId, empKeep);
		assert.equal(points.filter((p) => p.channel === 'email' && p.isPrimary).length, 1);
		assert.equal(points.find((p) => p.value === 'anna@example.ch')?.isPrimary, true);

		const addresses = await api.owner
			.selectFrom('party_addresses')
			.select(['zip', 'isPrimary', 'employmentId', 'context'])
			.where('partyId', '=', keep.id)
			.execute();
		assert.equal(addresses.length, 3);
		assert.equal(addresses.find((a) => a.zip === 'SW1A 2AA')?.employmentId, empKeep);
		assert.equal(addresses.filter((a) => a.context === 'private' && a.isPrimary).length, 1);

		const emps = await api.owner
			.selectFrom('party_employments')
			.selectAll()
			.where('personPartyId', '=', keep.id)
			.execute();
		assert.equal(emps.length, 1);

		const patientFacet = await api.owner
			.selectFrom('patient_facets')
			.select('referralNote')
			.where('partyId', '=', keep.id)
			.executeTakeFirstOrThrow();
		assert.equal(patientFacet.referralNote, 'Knie rechts');

		const remainingLinks = await api.owner
			.selectFrom('party_links')
			.select(['linkedPartyId', 'kind'])
			.where('partyId', '=', keep.id)
			.execute();
		assert.deepEqual(remainingLinks, [{ linkedPartyId: orgId, kind: 'insurer' }]);

		// Referencing records all point to keep.id (including append-only clinical notes and documents deduplicated).
		const [appt, inv, task, physioNote, spitexNote, need, comment, doc] = await Promise.all([
			api.owner.selectFrom('appointments').select('partyId').where('id', '=', apptId).executeTakeFirstOrThrow(),
			api.owner.selectFrom('invoices').select('partyId').where('id', '=', invId).executeTakeFirstOrThrow(),
			api.owner.selectFrom('tasks').select('partyId').where('id', '=', taskId).executeTakeFirstOrThrow(),
			api.owner.selectFrom('physio_notes').select('partyId').where('id', '=', physioNoteId).executeTakeFirstOrThrow(),
			api.owner.selectFrom('spitex_notes').select('partyId').where('id', '=', spitexNoteId).executeTakeFirstOrThrow(),
			api.owner.selectFrom('spitex_visit_needs').select('partyId').where('id', '=', needId).executeTakeFirstOrThrow(),
			api.owner.selectFrom('contact_comments').select('target').where('id', '=', commentId).executeTakeFirstOrThrow(),
			api.owner.selectFrom('documents').select('targets').where('id', '=', docId).executeTakeFirstOrThrow(),
		]);
		assert.equal(appt.partyId, keep.id);
		assert.equal(inv.partyId, keep.id);
		assert.equal(task.partyId, keep.id);
		assert.equal(physioNote.partyId, keep.id);
		assert.equal(spitexNote.partyId, keep.id);
		assert.equal(need.partyId, keep.id);
		assert.deepEqual(comment.target, { kind: 'party', id: keep.id });
		assert.deepEqual(doc.targets, [{ kind: 'party', id: keep.id }]);

		const auditRow = await api.owner
			.selectFrom('audit')
			.select(['action', 'target'])
			.where('tenantId', '=', admin.tenantId)
			.where('action', '=', 'party.merged')
			.executeTakeFirst();
		assert.deepEqual(auditRow, { action: 'party.merged', target: keep.id });
	});

	it('auto-demotes previous primary contact point, address and employment on sync write', async () => {
		const orgA = uuid();
		const orgB = uuid();
		const p = personPartyOps({ firstName: 'Max', lastName: 'Primär', email: 'first@example.ch' });
		const secondEmailId = uuid();
		const secondAddrId = uuid();
		const empA = uuid();
		const empB = uuid();

		const setup = await write([
			{ op: 'PUT', table: 'parties', id: orgA, data: { kind: 'organization', display_name: 'Org A' } },
			{ op: 'PUT', table: 'parties', id: orgB, data: { kind: 'organization', display_name: 'Org B' } },
			...[orgA, orgB].map((id) => ({
				op: 'PUT',
				table: 'party_organizations',
				id,
				data: { party_id: id, name: 'Praxis', legal_form: '', uid_number: '', vat_number: '', industry: '' },
			})),
			...p.ops,
			{
				op: 'PUT',
				table: 'party_employments',
				id: empA,
				data: {
					person_party_id: p.id,
					organization_party_id: orgA,
					role_title: 'Arzt',
					department: '',
					start_date: null,
					end_date: null,
					is_primary: 1,
				},
			},
		]);
		assert.equal(setup.status, 200, JSON.stringify(setup.body));

		// Write second primary email, second primary private address, and second primary employment.
		const promoted = await write([
			{
				op: 'PUT',
				table: 'party_contact_points',
				id: secondEmailId,
				data: {
					party_id: p.id,
					channel: 'email',
					context: 'private',
					employment_id: null,
					value: 'second@example.ch',
					label: '',
					is_primary: 1,
				},
			},
			{
				op: 'PUT',
				table: 'party_addresses',
				id: secondAddrId,
				data: {
					party_id: p.id,
					context: 'private',
					employment_id: null,
					street: 'Neuweg',
					house_number: '2',
					zip: '8000',
					city: 'Zürich',
					country: 'CH',
					extra: '',
					is_primary: 1,
				},
			},
			{
				op: 'PUT',
				table: 'party_employments',
				id: empB,
				data: {
					person_party_id: p.id,
					organization_party_id: orgB,
					role_title: 'Leitender Arzt',
					department: '',
					start_date: null,
					end_date: null,
					is_primary: 1,
				},
			},
		]);
		assert.equal(promoted.status, 200, JSON.stringify(promoted.body));

		const [emails, addresses, employments] = await Promise.all([
			api.owner
				.selectFrom('party_contact_points')
				.select(['value', 'isPrimary'])
				.where('partyId', '=', p.id)
				.where('channel', '=', 'email')
				.execute(),
			api.owner
				.selectFrom('party_addresses')
				.select(['zip', 'isPrimary'])
				.where('partyId', '=', p.id)
				.where('context', '=', 'private')
				.execute(),
			api.owner.selectFrom('party_employments').select(['id', 'isPrimary']).where('personPartyId', '=', p.id).execute(),
		]);
		assert.deepEqual(
			emails.filter((row) => row.isPrimary).map((row) => row.value),
			['second@example.ch'],
		);
		assert.deepEqual(
			addresses.filter((row) => row.isPrimary).map((row) => row.zip),
			['8000'],
		);
		assert.deepEqual(
			employments.filter((row) => row.isPrimary).map((row) => row.id),
			[empB],
		);
		for (const [field, target] of [
			['person_party_id', orgB],
			['organization_party_id', p.id],
		]) {
			const invalid = await write([{ op: 'PATCH', table: 'party_employments', id: empA, data: { [field]: target } }]);
			assert.equal(invalid.status, 400);
			assert.ok(invalid.body.error.fields[field === 'person_party_id' ? 'personPartyId' : 'organizationPartyId']);
		}
		const invalid = await write([
			{
				op: 'PUT',
				table: 'party_links',
				id: uuid(),
				data: { party_id: orgA, linked_party_id: p.id, kind: 'insurer', role: null, note: '' },
			},
		]);
		assert.equal(invalid.status, 400);
		assert.ok(invalid.body.error.fields.linkedPartyId);
		const scoped = uuid();
		const withPrimary = await write([
			{
				op: 'PUT',
				table: 'party_contact_points',
				id: scoped,
				data: {
					party_id: p.id,
					channel: 'email',
					context: 'private',
					employment_id: empA,
					value: 'scoped@example.ch',
					label: '',
					is_primary: 1,
				},
			},
		]);
		assert.equal(withPrimary.status, 200);
		assert.equal((await write([{ op: 'DELETE', table: 'party_employments', id: empA }])).status, 200);
		assert.deepEqual(
			await api.owner
				.selectFrom('party_contact_points')
				.select(['employmentId', 'isPrimary'])
				.where('id', '=', scoped)
				.executeTakeFirstOrThrow(),
			{ employmentId: null, isPrimary: false },
		);
	});

	it('merges duplicate employers and keeps the primary at the surviving employment for employees outside the merged parties', async () => {
		const person = personPartyOps({ firstName: 'Rosa', lastName: 'Test' });
		const employers = [uuid(), uuid()];
		const jobs = [uuid(), uuid()];
		const points = [uuid(), uuid()];
		const addresses = [uuid(), uuid()];
		const seed = await write([
			...person.ops,
			...employers.flatMap((id, i) => [
				{ op: 'PUT', table: 'parties', id, data: { kind: 'organization', display_name: 'Test AG' } },
				{
					op: 'PUT',
					table: 'party_organizations',
					id,
					data: { party_id: id, name: 'Test AG', legal_form: '', uid_number: '', vat_number: '', industry: '' },
				},
				{
					op: 'PUT',
					table: 'party_employments',
					id: jobs[i],
					data: {
						person_party_id: person.id,
						organization_party_id: id,
						role_title: 'Leitung',
						department: '',
						start_date: null,
						end_date: null,
						is_primary: Number(i === 0),
					},
				},
				{
					op: 'PUT',
					table: 'party_contact_points',
					id: points[i],
					data: {
						party_id: person.id,
						channel: 'phone',
						context: 'business',
						employment_id: jobs[i],
						value: '032 555 00 0' + i,
						label: '',
						is_primary: 1,
					},
				},
				{
					op: 'PUT',
					table: 'party_addresses',
					id: addresses[i],
					data: {
						party_id: person.id,
						context: 'business',
						employment_id: jobs[i],
						street: 'Weg',
						house_number: String(i + 1),
						zip: '2500',
						city: 'Biel',
						country: 'CH',
						extra: '',
						is_primary: 1,
					},
				},
			]),
		]);
		assert.equal(seed.status, 200, JSON.stringify(seed.body));
		const result = await call('POST', '/parties/merge', { keepId: employers[0], mergeId: employers[1] });
		assert.equal(result.status, 200, JSON.stringify(result.body));
		for (const [table, ids] of [
			['party_contact_points', points],
			['party_addresses', addresses],
		] as const) {
			const rows = await api.owner
				.selectFrom(table)
				.select(['id', 'employmentId', 'isPrimary'])
				.where('id', 'in', ids)
				.execute();
			for (const [i, id] of ids.entries())
				assert.deepEqual(
					rows.find((row) => row.id === id),
					{ id, employmentId: jobs[0], isPrimary: i === 0 },
				);
		}
	});

	it('preserves therapist identifiers when an employee facet moves onto a duplicate person', async () => {
		const keep = personPartyOps(),
			merge = personPartyOps();
		const saved = await write([
			...keep.ops,
			...merge.ops,
			{ op: 'PUT', table: 'party_roles', id: uuid(), data: { party_id: merge.id, role: 'employee', status: null } },
			{
				op: 'PUT',
				table: 'employee_facets',
				id: uuid(),
				data: {
					party_id: merge.id,
					user_id: null,
					employee_number: '42',
					job_title: 'Physio',
					department: '',
					weekly_target_minutes: null,
					active: 1,
					gln: '7601000000019',
					zsr: 'D654321',
				},
			},
		]);
		assert.equal(saved.status, 200);
		assert.equal((await call('POST', '/parties/merge', { keepId: keep.id, mergeId: merge.id })).status, 200);
		const row = await api.owner
			.selectFrom('employee_facets')
			.select(['gln', 'zsr', 'employeeNumber'])
			.where('tenantId', '=', admin.tenantId)
			.where('partyId', '=', keep.id)
			.executeTakeFirstOrThrow();
		assert.deepEqual(row, { gln: '7601000000019', zsr: 'D654321', employeeNumber: '42' });
	});

	it('keeps distinct staff accounts separate when merging contacts', async () => {
		await api.member(admin, 'merge-staff@example.test', ['contacts.read']);
		const staff = await api.owner
			.selectFrom('employee_facets')
			.select('partyId')
			.where('tenantId', '=', admin.tenantId)
			.where('userId', 'is not', null)
			.limit(2)
			.execute();
		assert.equal(staff.length, 2);
		assert.equal(
			(await call('POST', '/parties/merge', { keepId: staff[0]!.partyId, mergeId: staff[1]!.partyId })).status,
			409,
		);
	});

	it('supports a single person holding employee and patient roles concurrently with isolated facets', async () => {
		await api.member(admin, 'dual-staff@example.ch', [
			'contacts.read',
			'contacts.write',
			'physio.read',
			'physio.write',
		]);
		const memberUser = await api.owner
			.selectFrom('users')
			.select('id')
			.where('email', '=', 'dual-staff@example.ch')
			.executeTakeFirstOrThrow();

		const facet = await api.owner
			.selectFrom('employee_facets')
			.select(['partyId'])
			.where('tenantId', '=', admin.tenantId)
			.where('userId', '=', memberUser.id)
			.executeTakeFirstOrThrow();

		// Add patient role & patient_facet to the same employee party without duplicating the person row.
		const added = await write([
			{ op: 'PUT', table: 'party_roles', id: uuid(), data: { party_id: facet.partyId, role: 'patient' } },
			{
				op: 'PUT',
				table: 'patient_facets',
				id: uuid(),
				data: {
					party_id: facet.partyId,
					ahv_number: '756.9999.8888.77',
					insurance_number: '123456',
					billing_mode: 'tiers_garant',
					referral_note: 'Schulter',
				},
			},
		]);
		assert.equal(added.status, 200, JSON.stringify(added.body));

		const partyRolesRows = await api.owner
			.selectFrom('party_roles')
			.select('role')
			.where('partyId', '=', facet.partyId)
			.execute();
		assert.deepEqual(partyRolesRows.map((r) => r.role).sort(), ['employee', 'patient']);

		const totalPartyCountForUser = await api.owner
			.selectFrom('parties')
			.select('id')
			.where('id', '=', facet.partyId)
			.execute();
		assert.equal(totalPartyCountForUser.length, 1);
	});

	it('names a party after its profile, whatever name the device sent', async () => {
		const person = personPartyOps({ firstName: 'Rosa', lastName: 'Neu', displayName: 'veraltet', email: '' });
		const orgId = uuid();
		const created = await write([
			...person.ops,
			{ op: 'PUT', table: 'parties', id: orgId, data: { kind: 'organization', display_name: '' } },
			{
				op: 'PUT',
				table: 'party_organizations',
				id: orgId,
				data: { party_id: orgId, name: ' Praxis Linde ', legal_form: '', uid_number: '', vat_number: '', industry: '' },
			},
		]);
		assert.equal(created.status, 200, JSON.stringify(created.body));
		const nameOf = async (id: string) =>
			(await api.owner.selectFrom('parties').select('displayName').where('id', '=', id).executeTakeFirstOrThrow())
				.displayName;
		assert.equal(await nameOf(person.id), 'Rosa Neu');
		assert.equal(await nameOf(orgId), 'Praxis Linde');

		const renamed = await write([
			{ op: 'PATCH', table: 'party_people', id: person.id, data: { last_name: 'Neu-Keller' } },
		]);
		assert.equal(renamed.status, 200, JSON.stringify(renamed.body));
		assert.equal(await nameOf(person.id), 'Rosa Neu-Keller');
	});

	it('keeps a party that an invoice names, and says why', async () => {
		const person = personPartyOps({ firstName: 'Ines', lastName: 'Rechnung', email: '' });
		const created = await write([
			...person.ops,
			{ op: 'PUT', table: 'invoices', id: uuid(), data: invoiceRow(person.id) },
		]);
		assert.equal(created.status, 200, JSON.stringify(created.body));
		const refused = await write([{ op: 'DELETE', table: 'parties', id: person.id }]);
		assert.equal(refused.status, 409, JSON.stringify(refused.body));
		assert.equal(refused.body.error.code, 'error.ws.party_in_use');
		const kept = await api.owner.selectFrom('party_people').select('id').where('id', '=', person.id).execute();
		assert.equal(kept.length, 1, 'the profile stays with the party');
	});

	it('keeps an issued invoice with its party', async () => {
		const [debtor, other] = [personPartyOps({ email: '' }), personPartyOps({ firstName: 'Zoe', email: '' })];
		const invoiceId = uuid();
		const created = await write([
			...debtor.ops,
			...other.ops,
			{ op: 'PUT', table: 'invoices', id: invoiceId, data: invoiceRow(debtor.id, { status: 'open' }) },
		]);
		assert.equal(created.status, 200, JSON.stringify(created.body));
		const moved = await write([{ op: 'PATCH', table: 'invoices', id: invoiceId, data: { party_id: other.id } }]);
		assert.equal(moved.status, 400, JSON.stringify(moved.body));
		const invoice = await api.owner
			.selectFrom('invoices')
			.select('partyId')
			.where('id', '=', invoiceId)
			.executeTakeFirstOrThrow();
		assert.equal(invoice.partyId, debtor.id);
	});

	it("lets only who may set a party's roles remove or merge it, and moves hidden relationships along", async () => {
		const client = personPartyOps({ firstName: 'Clara', lastName: 'Klientin', email: '' });
		const [doctor, duplicate] = [
			personPartyOps({ firstName: 'Remo', lastName: 'Arzt', email: 'remo@example.ch' }),
			personPartyOps({ firstName: 'Remo', lastName: 'Arzt', email: 'remo@example.ch' }),
		];
		const created = await write([
			...client.ops,
			...doctor.ops,
			...duplicate.ops,
			{ op: 'PUT', table: 'party_roles', id: uuid(), data: { party_id: client.id, role: 'client' } },
			{
				op: 'PUT',
				table: 'party_links',
				id: uuid(),
				data: { party_id: client.id, linked_party_id: duplicate.id, kind: 'gp', role: 'client', note: '' },
			},
		]);
		assert.equal(created.status, 200, JSON.stringify(created.body));
		// The office manages contacts, but sees nothing of the Spitex.
		const office = await api.member(admin, 'parties-office@example.ch', ['contacts.read', 'contacts.write']);

		// The client role would leave with the party: refused, and the party stays.
		const removedClient = await write([{ op: 'DELETE', table: 'parties', id: client.id }], office.token);
		assert.equal(removedClient.status, 403, JSON.stringify(removedClient.body));
		// So would the relationship made for the client role, though the office cannot see it.
		const removedDoctor = await write([{ op: 'DELETE', table: 'parties', id: duplicate.id }], office.token);
		assert.equal(removedDoctor.status, 403, JSON.stringify(removedDoctor.body));
		const kept = await api.owner
			.selectFrom('parties')
			.select('id')
			.where('id', 'in', [client.id, duplicate.id])
			.execute();
		assert.equal(kept.length, 2);

		// The office cannot read the client-only label catalogue. The keep party's
		// existing value still wins for that single-choice group.
		const group = uuid(),
			first = uuid(),
			second = uuid();
		await api.owner
			.insertInto('contact_label_groups')
			.values({ id: group, tenantId: admin.tenantId, name: 'Clinical', multiple: false, role: 'client' })
			.execute();
		await api.owner
			.insertInto('contact_labels')
			.values(
				[first, second].map((id) => ({
					id,
					tenantId: admin.tenantId,
					groupId: group,
					role: 'client' as const,
					name: id,
				})),
			)
			.execute();
		for (const [id, label] of [
			[doctor.id, first],
			[duplicate.id, second],
		]) {
			await api.owner
				.updateTable('parties')
				.set({ labels: JSON.stringify([label]) })
				.where('id', '=', id)
				.execute();
		}

		// Merging the duplicate doctor keeps the client's GP: the relationship moves to the party that stays.
		const merged = await office.browser.call('POST', '/parties/merge', {
			token: office.token,
			body: { keepId: doctor.id, mergeId: duplicate.id },
		});
		assert.equal(merged.status, 200, JSON.stringify(merged.body));
		const labelled = await api.owner
			.selectFrom('parties')
			.select('labels')
			.where('id', '=', doctor.id)
			.executeTakeFirstOrThrow();
		assert.deepEqual(labelled.labels, [first]);
		const links = await api.owner
			.selectFrom('party_links')
			.select(['linkedPartyId', 'kind', 'role'])
			.where('partyId', '=', client.id)
			.execute();
		assert.deepEqual(links, [{ linkedPartyId: doctor.id, kind: 'gp', role: 'client' }]);
	});
});
