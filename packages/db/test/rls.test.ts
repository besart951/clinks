import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { createDb, type Db } from '../src/client.ts';
import { inScope } from '../src/scope.ts';
import { createTestDatabase, type TestDatabase } from '../src/testing.ts';

let database: TestDatabase;
let owner: Db;
let app: Db;
const tenantA = randomUUID();
const tenantB = randomUUID();
const alice = randomUUID();
const bob = randomUUID();
const roleA = randomUUID();
const roleB = randomUUID();

beforeAll(async () => {
	database = await createTestDatabase();
	owner = createDb(database.ownerUrl, { max: 2 });
	app = createDb(database.appUrl, { max: 2 });
	await owner
		.insertInto('tenants')
		.values([
			{ id: tenantA, name: 'A', industry: 'physio' },
			{ id: tenantB, name: 'B', industry: 'spitex' },
		])
		.execute();
	await owner
		.insertInto('users')
		.values([
			{ id: alice, email: 'alice@example.ch', globalRole: null, emailVerifiedAt: null },
			{ id: bob, email: 'bob@example.ch', globalRole: null, emailVerifiedAt: null },
		])
		.execute();
	await owner
		.insertInto('roles')
		.values([
			{ id: roleA, tenantId: tenantA, name: 'Administrator', kind: 'administrator' },
			{ id: roleB, tenantId: tenantB, name: 'Administrator', kind: 'administrator' },
		])
		.execute();
	await owner
		.insertInto('memberships')
		.values([
			{ id: randomUUID(), tenantId: tenantA, userId: alice, roleId: roleA },
			{ id: randomUUID(), tenantId: tenantB, userId: bob, roleId: roleB },
		])
		.execute();
});

afterAll(async () => {
	await owner?.destroy();
	await app?.destroy();
	await database?.drop();
});

describe('row-level security', () => {
	it('keeps a scoped read snapshot consistent across commits and restores ordinary transactions afterwards', async () => {
		const scope = { tenantId: tenantA, userId: alice };
		try {
			await inScope(
				app,
				scope,
				async (tx) => {
					const tenants = () => tx.selectFrom('tenants').select(['id', 'name']).execute();
					const first = await tenants();
					assert.deepEqual(first, [{ id: tenantA, name: 'A' }]);
					assert.equal(
						(await sql<{ mode: string }>`select current_setting('transaction_read_only') as mode`.execute(tx)).rows[0]
							.mode,
						'on',
					);
					await owner.updateTable('tenants').set({ name: 'Renamed' }).where('id', '=', tenantA).execute();
					assert.deepEqual(await tenants(), first);
				},
				{ readOnlySnapshot: true },
			);
			await inScope(app, scope, async (tx) => {
				assert.equal((await tx.selectFrom('tenants').select('name').executeTakeFirstOrThrow()).name, 'Renamed');
				assert.equal(
					(await sql<{ mode: string }>`select current_setting('transaction_read_only') as mode`.execute(tx)).rows[0]
						.mode,
					'off',
				);
			});
		} finally {
			await owner.updateTable('tenants').set({ name: 'A' }).where('id', '=', tenantA).execute();
		}
	});

	it('shows a tenant only its own rows', async () => {
		const rows = await inScope(app, { tenantId: tenantA, userId: alice }, (tx) =>
			tx.selectFrom('memberships').select(['tenantId']).execute(),
		);
		assert.deepEqual(
			rows.map((row) => row.tenantId),
			[tenantA],
		);
	});

	it('shows nothing without a scope', async () => {
		const rows = await app.selectFrom('memberships').selectAll().execute();
		assert.equal(rows.length, 0);
	});

	it('lets a user see their own memberships and tenants across tenants, nothing else', async () => {
		const tenants = await inScope(app, { tenantId: null, userId: alice }, (tx) =>
			tx.selectFrom('tenants').select('id').execute(),
		);
		assert.deepEqual(
			tenants.map((row) => row.id),
			[tenantA],
		);
	});

	it('refuses writes into another tenant', async () => {
		await assert.rejects(
			inScope(app, { tenantId: tenantA, userId: alice }, (tx) =>
				tx.insertInto('roles').values({ id: randomUUID(), tenantId: tenantB, name: 'Evil', kind: 'custom' }).execute(),
			),
			/row-level security/,
		);
		const updated = await inScope(app, { tenantId: tenantA, userId: alice }, (tx) =>
			tx.updateTable('tenants').set({ name: 'Taken' }).where('id', '=', tenantB).executeTakeFirst(),
		);
		assert.equal(updated.numUpdatedRows, 0n);
	});

	it('keeps the scope inside its transaction', async () => {
		await inScope(app, { tenantId: tenantA, userId: alice }, async () => {});
		const rows = await app.selectFrom('roles').selectAll().execute();
		assert.equal(rows.length, 0);
	});

	it('reaches the auth schema through the camel-case plugin', async () => {
		const rows = await app.selectFrom('auth.refreshTokens').selectAll().execute();
		assert.equal(rows.length, 0);
	});
});

it('updates the stream lookup on role, module and membership changes within the same transaction', async () => {
	await inScope(app, { tenantId: tenantA, userId: alice }, async (tx) => {
		const read = async () =>
			(await tx.selectFrom('syncAccess').select('readPermissions').where('userId', '=', alice).executeTakeFirst())
				?.readPermissions;
		const setPermissions = (permissions: string[]) =>
			tx.updateTable('roles').set({ permissions }).where('id', '=', roleA).execute();
		await setPermissions(['contacts.read', 'finance.read']);
		await tx
			.updateTable('tenants')
			.set({ enabledModules: ['finance'] })
			.where('id', '=', tenantA)
			.execute();
		assert.deepEqual(await read(), ['contacts.read', 'finance.read']);
		await setPermissions(['contacts.read']);
		assert.deepEqual(await read(), ['contacts.read']);
		await setPermissions(['contacts.read', 'finance.read']);
		assert.deepEqual(await read(), ['contacts.read', 'finance.read']);
		await tx.updateTable('tenants').set({ enabledModules: [] }).where('id', '=', tenantA).execute();
		assert.deepEqual(await read(), ['contacts.read']);
		assert.equal((await tx.selectFrom('syncAccess').select('id').where('tenantId', '=', tenantB).execute()).length, 0);
		await tx.updateTable('memberships').set({ status: 'inactive' }).where('userId', '=', alice).execute();
		assert.equal(await read(), undefined);
	});
});
it('keeps operational access out of another team while retaining access to that team', async () => {
	const operator = randomUUID();
	await owner
		.insertInto('users')
		.values({ id: operator, email: 'platform@example.test', globalRole: 'super_administrator', emailVerifiedAt: null })
		.execute();
	await owner
		.insertInto('memberships')
		.values([
			{ id: randomUUID(), tenantId: tenantA, roleId: roleA, userId: operator },
			{ id: randomUUID(), tenantId: tenantB, roleId: roleB, userId: operator, platformAccess: true },
		])
		.execute();
	const directory = (tenantId: string, userId: string) =>
		inScope(app, { tenantId, userId }, (tx) =>
			tx
				.selectFrom('memberships')
				.select('userId')
				.where('tenantId', '=', tenantId)
				.execute()
				.then((rows) => rows.map((row) => row.userId)),
		);
	assert.ok(!(await directory(tenantB, bob)).includes(operator));
	assert.ok((await directory(tenantA, alice)).includes(operator));
	assert.ok((await directory(tenantB, operator)).includes(bob));
});

it('keeps recurring client needs inside the planning tenant', async () => {
	const partyId = randomUUID(),
		id = randomUUID();
	await owner
		.insertInto('parties')
		.values({ id: partyId, tenantId: tenantB, kind: 'person', displayName: 'Rls Muster' })
		.execute();
	await owner
		.insertInto('party_people')
		.values({ id: partyId, tenantId: tenantB, partyId, kind: 'person', lastName: 'Muster' })
		.execute();
	await owner
		.insertInto('spitex_visit_needs')
		.values({
			id,
			tenantId: tenantB,
			partyId,
			title: 'Einkaufen',
			startsOn: '2027-04-05',
			endsOn: '2027-04-05',
			weekdays: '[1]',
			startTime: '10:00',
			durationMinutes: 30,
		})
		.execute();
	const seen = await inScope(app, { tenantId: tenantA, userId: alice }, (tx) =>
		tx.selectFrom('spitex_visit_needs').select('id').where('id', '=', id).execute(),
	);
	assert.deepEqual(seen, []);
});

it('isolates all tenant tables by RLS and blocks deleting newsletter_consents', async () => {
	const partyId = randomUUID();
	const appointmentId = randomUUID();
	const folderId = randomUUID();
	const documentId = randomUUID();
	const versionId = randomUUID();
	const shareId = randomUUID();
	const invoiceId = randomUUID();
	const expenseId = randomUUID();
	const taskId = randomUUID();
	const contactCommentId = randomUUID();
	const taskCommentId = randomUUID();
	const invoiceCommentId = randomUUID();
	const mailId = randomUUID();
	const templateId = randomUUID();
	const campaignId = randomUUID();
	const prescriptionId = randomUUID();
	const physioNoteId = randomUUID();
	const spitexNoteId = randomUUID();
	const timeEntryId = randomUUID();
	const notificationId = randomUUID();
	const storageConfigId = randomUUID();
	const weekReleaseId = randomUUID();
	const invoiceSendId = randomUUID();
	const bankImportId = randomUUID();
	const bankEntryId = randomUUID();
	const outboxId = randomUUID();
	const domainId = randomUUID();
	const senderId = randomUUID();
	const formId = randomUUID();
	const requestId = randomUUID();
	const consentId = randomUUID();
	const roleEntryId = randomUUID();
	const labelGroupId = randomUUID();
	const labelId = randomUUID();
	const orgPartyId = randomUUID();
	const employmentId = randomUUID();
	const contactPointId = randomUUID();
	const addressId = randomUUID();
	const clientFacetId = randomUUID();
	const patientFacetId = randomUUID();
	const employeeFacetId = randomUUID();
	const financeFacetId = randomUUID();
	const referrerFacetId = randomUUID();
	const linkId = randomUUID();
	const billingEventId = `evt_${randomUUID()}`;

	await owner
		.insertInto('parties')
		.values([
			{ id: partyId, tenantId: tenantB, kind: 'person', displayName: 'Rls Person' },
			{ id: orgPartyId, tenantId: tenantB, kind: 'organization', displayName: 'Kasse B' },
		])
		.execute();
	await owner
		.insertInto('party_people')
		.values({ id: partyId, tenantId: tenantB, partyId, kind: 'person', lastName: 'Rls' })
		.execute();
	await owner
		.insertInto('party_organizations')
		.values({ id: orgPartyId, tenantId: tenantB, partyId: orgPartyId, kind: 'organization', name: 'Kasse B' })
		.execute();
	await owner
		.insertInto('party_employments')
		.values({ id: employmentId, tenantId: tenantB, personPartyId: partyId, organizationPartyId: orgPartyId })
		.execute();
	await owner
		.insertInto('party_contact_points')
		.values({
			id: contactPointId,
			tenantId: tenantB,
			partyId,
			channel: 'email',
			context: 'private',
			value: 'rls@b.ch',
		})
		.execute();
	await owner
		.insertInto('party_addresses')
		.values({
			id: addressId,
			tenantId: tenantB,
			partyId,
			context: 'private',
			street: 'Weg 1',
			zip: '3000',
			city: 'Bern',
		})
		.execute();
	await owner
		.insertInto('appointments')
		.values({
			id: appointmentId,
			tenantId: tenantB,
			title: 'Rls',
			kind: 'physio',
			status: 'planned',
			startsAt: '2026-12-01T10:00:00.000Z',
			endsAt: '2026-12-01T11:00:00.000Z',
		})
		.execute();
	await owner.insertInto('folders').values({ id: folderId, tenantId: tenantB, name: 'Rls' }).execute();
	await owner
		.insertInto('documents')
		.values({
			id: documentId,
			tenantId: tenantB,
			name: 'rls.pdf',
			mimeType: 'application/pdf',
			size: 10,
			dataUrl: 'data:text/plain;base64,SGk=',
			targets: '[]',
			uploadedBy: bob,
		})
		.execute();
	await owner
		.insertInto('documentVersions')
		.values({
			id: versionId,
			tenantId: tenantB,
			documentId,
			objectKey: `tenants/${tenantB}/${versionId}`,
			objectVersion: 'v1',
			size: 10,
			mimeType: 'application/pdf',
			authorId: bob,
		})
		.execute();
	await owner
		.insertInto('documentShares')
		.values({ id: shareId, tenantId: tenantB, documentId, expiresAt: new Date('2026-12-31T00:00:00Z') })
		.execute();
	await owner
		.insertInto('invoices')
		.values({
			id: invoiceId,
			tenantId: tenantB,
			number: '2026-8888',
			kind: 'invoice',
			partyId,
			issueDate: '2026-11-01',
			dueDate: '2026-12-01',
			status: 'draft',
			lines: '[]',
			payments: '[]',
			reminderLevel: 0,
			notes: '',
			appointmentIds: '[]',
		})
		.execute();
	await owner
		.insertInto('expenses')
		.values({
			id: expenseId,
			tenantId: tenantB,
			date: '2026-11-01',
			description: 'Exp',
			supplier: 'Sup',
			category: 'other',
			amount: 100,
			vatRate: 810,
			status: 'open',
		})
		.execute();
	await owner
		.insertInto('tasks')
		.values({
			id: taskId,
			tenantId: tenantB,
			title: 'Task',
			description: '',
			status: 'open',
			priority: 'medium',
			assigneeIds: '[]',
			labels: '[]',
			sortOrder: 1,
			checklist: '[]',
		})
		.execute();
	await owner
		.insertInto('contact_comments')
		.values({
			id: contactCommentId,
			tenantId: tenantB,
			target: JSON.stringify({ kind: 'party', id: partyId }),
			authorId: bob,
			body: 'note',
			mentions: '[]',
		})
		.execute();
	await owner
		.insertInto('task_comments')
		.values({
			id: taskCommentId,
			tenantId: tenantB,
			target: JSON.stringify({ kind: 'task', id: taskId }),
			authorId: bob,
			body: 'note',
			mentions: '[]',
		})
		.execute();
	await owner
		.insertInto('invoice_comments')
		.values({
			id: invoiceCommentId,
			tenantId: tenantB,
			target: JSON.stringify({ kind: 'invoice', id: invoiceId }),
			authorId: bob,
			body: 'note',
			mentions: '[]',
		})
		.execute();
	await owner
		.insertInto('mails')
		.values({
			id: mailId,
			tenantId: tenantB,
			folder: 'inbox',
			sender: 'a@b.ch',
			fromName: 'A',
			recipients: '["b@c.ch"]',
			subject: 'S',
			body: 'B',
			sentAt: '2026-11-01T10:00:00.000Z',
			isRead: false,
			starred: false,
		})
		.execute();
	await owner
		.insertInto('templates')
		.values({ id: templateId, tenantId: tenantB, name: 'T', subject: 'S', body: 'B' })
		.execute();
	await owner
		.insertInto('campaigns')
		.values({
			id: campaignId,
			tenantId: tenantB,
			name: 'C',
			subject: 'S',
			previewText: '',
			body: 'B',
			audienceLabels: '[]',
			status: 'draft',
			stats: '{}',
		})
		.execute();
	await owner
		.insertInto('prescriptions')
		.values({
			id: prescriptionId,
			tenantId: tenantB,
			partyId,
			doctor: 'Dr',
			diagnosis: 'Dx',
			tariff: '7301',
			sessionsPrescribed: 9,
			issuedOn: '2026-11-01',
			validUntil: '2026-12-31',
		})
		.execute();
	await owner
		.insertInto('physio_notes')
		.values({
			id: physioNoteId,
			tenantId: tenantB,
			kind: 'physio',
			partyId,
			date: '2026-11-01',
			authorId: bob,
			subjective: '',
			objective: '',
			assessment: '',
			plan: '',
		})
		.execute();
	await owner
		.insertInto('spitex_notes')
		.values({
			id: spitexNoteId,
			tenantId: tenantB,
			kind: 'spitex',
			partyId,
			date: '2026-11-01',
			authorId: bob,
			subjective: '',
			objective: '',
			assessment: '',
			plan: '',
		})
		.execute();
	await owner
		.insertInto('time_entries')
		.values({ id: timeEntryId, tenantId: tenantB, userId: bob, date: '2026-11-01', minutes: 15, description: 'w' })
		.execute();
	await owner
		.insertInto('notifications')
		.values({
			id: notificationId,
			tenantId: tenantB,
			userId: bob,
			kind: 'info',
			message: '{}',
			href: '/',
			isRead: false,
		})
		.execute();
	await owner
		.insertInto('planningRooms')
		.values({ tenantId: tenantB, state: Uint8Array.from([1, 2, 3]) })
		.execute();
	await owner
		.insertInto('billingAccounts')
		.values({ tenantId: tenantB, customerId: `cus_${randomUUID()}` })
		.execute();
	await owner.insertInto('billingEvents').values({ id: billingEventId, tenantId: tenantB }).execute();
	await owner
		.insertInto('auth.storageConfigs')
		.values({
			id: storageConfigId,
			tenantId: tenantB,
			provider: 'infomaniak',
			endpoint: 'https://s3.pub1.infomaniak.cloud',
			region: 'dc3-a',
			bucket: 'b',
			accessKeyId: 'k',
			secretCiphertext: 'c',
			secretHint: 'h',
			pathStyle: true,
			locationAcknowledgedAt: null,
			lastCheckAt: null,
			lastCheckOk: null,
			createdBy: bob,
		})
		.execute();
	await owner
		.insertInto('spitex_week_releases')
		.values({ id: weekReleaseId, tenantId: tenantB, weekStart: '2026-11-23', releasedBy: bob })
		.execute();
	await owner
		.insertInto('invoiceSends')
		.values({
			id: invoiceSendId,
			tenantId: tenantB,
			invoiceId,
			kind: 'invoice',
			level: null,
			documentId,
			recipient: 'x@y.ch',
			method: 'link',
			sentAt: new Date(),
			sentBy: bob,
			linkExpiresAt: new Date('2026-12-31T00:00:00Z'),
			openedAt: null,
		})
		.execute();
	await owner
		.insertInto('bankImports')
		.values({
			id: bankImportId,
			tenantId: tenantB,
			fileName: 'camt.xml',
			kind: 'camt.054',
			sha256: 'deadbeef',
			documentId,
			importedAt: new Date(),
			importedBy: bob,
			credits: 1,
			booked: 0,
			duplicates: 0,
		})
		.execute();
	await owner
		.insertInto('bankEntries')
		.values({
			id: bankEntryId,
			tenantId: tenantB,
			importId: bankImportId,
			bankRef: 'ref-rls',
			bookedOn: '2026-11-01',
			amount: 100,
			currency: 'CHF',
			reference: '',
			debtor: '',
			info: '',
			status: 'open',
			invoiceId: null,
		})
		.execute();
	await owner
		.insertInto('mailOutbox')
		.values({
			id: outboxId,
			tenantId: tenantB,
			senderId: null,
			kind: 'system',
			fromName: 'B',
			replyTo: null,
			recipient: 'x@y.ch',
			subject: 'S',
			textBody: 'T',
			htmlBody: '<p>T</p>',
			partyId: null,
			campaignId: null,
			error: null,
			messageId: null,
			sentAt: null,
		})
		.execute();
	await owner
		.insertInto('mailDomains')
		.values({
			id: domainId,
			tenantId: tenantB,
			domain: 'b-rls.example.ch',
			purpose: 'business',
			selector: 's1',
			dkimPublicKey: 'pk',
			checkedAt: null,
		})
		.execute();
	await owner
		.insertInto('auth.mailDomainKeys')
		.values({ domainId, tenantId: tenantB, privateKeyCiphertext: 'cipher' })
		.execute();
	await owner
		.insertInto('mailSenders')
		.values({
			id: senderId,
			tenantId: tenantB,
			domainId,
			kind: 'business',
			address: 'info@b-rls.example.ch',
			displayName: 'B',
			replyTo: null,
			userId: null,
		})
		.execute();
	await owner
		.insertInto('mailSuppressions')
		.values({ tenantId: tenantB, address: 'bounced@b-rls.example.ch', scope: 'all', reason: 'bounced' })
		.execute();
	await owner
		.insertInto('newsletterForms')
		.values({
			id: formId,
			tenantId: tenantB,
			token: `tok-${randomUUID()}`,
			title: 'Form',
			intro: '',
			consentText: 'Yes',
		})
		.execute();
	await owner
		.insertInto('newsletterRequests')
		.values({ id: requestId, tenantId: tenantB, formId, firstName: 'A', lastName: 'B', email: 'a@b.ch', ipHash: null })
		.execute();
	await owner
		.insertInto('newsletterConsents')
		.values({
			id: consentId,
			tenantId: tenantB,
			partyId,
			status: 'subscribed',
			source: 'form',
			ipHash: null,
			actorId: null,
			campaignId: null,
		})
		.execute();
	await owner
		.insertInto('party_roles')
		.values({ id: roleEntryId, tenantId: tenantB, partyId, role: 'referrer' })
		.execute();
	await owner.insertInto('client_facets').values({ id: clientFacetId, tenantId: tenantB, partyId }).execute();
	await owner.insertInto('patient_facets').values({ id: patientFacetId, tenantId: tenantB, partyId }).execute();
	await owner.insertInto('employee_facets').values({ id: employeeFacetId, tenantId: tenantB, partyId }).execute();
	await owner
		.insertInto('finance_facets')
		.values({ id: financeFacetId, tenantId: tenantB, partyId: orgPartyId })
		.execute();
	await owner.insertInto('referrer_facets').values({ id: referrerFacetId, tenantId: tenantB, partyId }).execute();
	await owner
		.insertInto('contact_label_groups')
		.values({ id: labelGroupId, tenantId: tenantB, name: 'Group B', multiple: false, role: null, position: 0 })
		.execute();
	await owner
		.insertInto('contact_labels')
		.values({ id: labelId, tenantId: tenantB, groupId: labelGroupId, name: 'Opt B', color: 'blue', position: 0 })
		.execute();
	await owner
		.insertInto('party_links')
		.values({ id: linkId, tenantId: tenantB, partyId, linkedPartyId: orgPartyId, kind: 'insurer', role: null })
		.execute();

	await owner
		.insertInto('contractTemplates')
		.values({ id: randomUUID(), tenantId: tenantB, scope: 'physio', kind: 'editor', title: 'Scope' })
		.execute();
	await owner
		.insertInto('contracts')
		.values({
			id: randomUUID(),
			tenantId: tenantB,
			partyId,
			title: 'Scope',
			scope: 'physio',
			kind: 'editor',
			fieldsSnapshot: '[]',
			locale: 'de-CH',
			expiresAt: new Date(),
		})
		.execute();
	await owner
		.insertInto('auth.contractRequests')
		.values({
			id: randomUUID(),
			tenantId: tenantB,
			userId: bob,
			operation: 'issue',
			requestId: randomUUID(),
			payloadHash: Buffer.alloc(32),
		})
		.execute();
	const tables = [
		'contract_templates',
		'contracts',
		'auth.contract_requests',
		'parties',
		'party_people',
		'party_organizations',
		'party_employments',
		'party_contact_points',
		'party_addresses',
		'party_roles',
		'client_facets',
		'patient_facets',
		'employee_facets',
		'finance_facets',
		'referrer_facets',
		'party_links',
		'appointments',
		'folders',
		'documents',
		'document_versions',
		'document_shares',
		'invoices',
		'expenses',
		'tasks',
		'contact_comments',
		'task_comments',
		'invoice_comments',
		'mails',
		'templates',
		'campaigns',
		'prescriptions',
		'physio_notes',
		'spitex_notes',
		'time_entries',
		'notifications',
		'invoice_number_counters',
		'invoice_number_reservations',
		'planning_rooms',
		'billing_accounts',
		'billing_events',
		'sync_access',
		'auth.storage_configs',
		'spitex_week_releases',
		'invoice_sends',
		'bank_imports',
		'bank_entries',
		'mail_outbox',
		'mail_domains',
		'auth.mail_domain_keys',
		'mail_senders',
		'mail_suppressions',
		'newsletter_forms',
		'newsletter_requests',
		'newsletter_consents',
		'contact_label_groups',
		'contact_labels',
		'work_time_blocks',
		'work_time_days',
		'work_time_weeks',
		'work_time_accounts',
		'vacation_requests',
		'employee_target_times',
		'care_orders',
		'visit_services',
		'care_months',
		'physio_tariff_settings',
		'care_goals',
		'medications',
		'vital_limits',
		'vital_signs',
		'wounds',
		'wound_entries',
	] as const;

	await inScope(app, { tenantId: tenantA, userId: alice }, async (tx) => {
		for (const table of tables) {
			const res = await sql<{
				n: string;
			}>`SELECT count(*)::text AS n FROM ${sql.raw(table)} WHERE tenant_id = ${tenantB}`.execute(tx);
			assert.equal(res.rows[0]?.n, '0', `tenantB leaked through RLS in ${table}`);
		}
	});

	// Append-only audit trail: clinks_app cannot delete newsletter_consents even within its own tenant.
	const consentAId = randomUUID();
	const partyAId = randomUUID();
	await owner
		.insertInto('parties')
		.values({ id: partyAId, tenantId: tenantA, kind: 'person', displayName: 'Consent Person' })
		.execute();
	await owner
		.insertInto('newsletterConsents')
		.values({
			id: consentAId,
			tenantId: tenantA,
			partyId: partyAId,
			status: 'subscribed',
			source: 'manual',
			ipHash: null,
			actorId: alice,
			campaignId: null,
		})
		.execute();
	await assert.rejects(
		inScope(app, { tenantId: tenantA, userId: alice }, (tx) =>
			tx.deleteFrom('newsletterConsents').where('id', '=', consentAId).execute(),
		),
		/permission denied/,
	);
	await assert.rejects(
		inScope(app, { tenantId: tenantA, userId: alice }, (tx) =>
			tx.updateTable('newsletterConsents').set({ email: 'changed@example.ch' }).where('id', '=', consentAId).execute(),
		),
		/permission denied/,
	);
	for (const role of ['clinks_app', 'clinks_api']) {
		const privileges = await sql<{
			canEdit: boolean;
		}>`select has_table_privilege(${role}, 'newsletter_consents', 'UPDATE, DELETE') as can_edit`.execute(owner);
		assert.equal(privileges.rows[0].canEdit, false);
	}
});

it('enforces per-facet RLS isolation, composite (tenant_id, id) FKs, and kind discriminator FKs', async () => {
	await owner
		.updateTable('memberships')
		.set({ status: 'active' })
		.where('tenantId', '=', tenantA)
		.where('userId', '=', alice)
		.execute();
	const personId = randomUUID();
	const orgId = randomUUID();
	await owner
		.insertInto('parties')
		.values([
			{ id: personId, tenantId: tenantA, kind: 'person', displayName: 'Dual Role' },
			{ id: orgId, tenantId: tenantA, kind: 'organization', displayName: 'Praxis AG' },
		])
		.execute();
	await owner
		.insertInto('party_people')
		.values({ id: personId, tenantId: tenantA, partyId: personId, kind: 'person', firstName: 'Dual', lastName: 'Role' })
		.execute();
	await owner
		.insertInto('party_roles')
		.values([
			{ id: randomUUID(), tenantId: tenantA, partyId: personId, role: 'client', status: 'active' },
			{ id: randomUUID(), tenantId: tenantA, partyId: personId, role: 'patient', status: null },
			{ id: randomUUID(), tenantId: tenantA, partyId: personId, role: 'employee', status: null },
		])
		.execute();
	await owner
		.insertInto('client_facets')
		.values({ id: randomUUID(), tenantId: tenantA, partyId: personId, ahvNumber: '756.0000.0000.01' })
		.execute();
	await owner
		.insertInto('patient_facets')
		.values({ id: randomUUID(), tenantId: tenantA, partyId: personId, referralNote: 'Private Physio Note' })
		.execute();
	await owner
		.insertInto('employee_facets')
		.values({ id: randomUUID(), tenantId: tenantA, partyId: personId, employeeNumber: 'E-01' })
		.execute();
	await owner
		.insertInto('finance_facets')
		.values({ id: randomUUID(), tenantId: tenantA, partyId: personId, debtorNumber: 'D-01' })
		.execute();

	// 1. Alice with contacts.read only sees party/employee, zero client/patient/finance facets or health roles.
	await inScope(app, { tenantId: tenantA, userId: alice }, async (tx) => {
		await tx
			.updateTable('roles')
			.set({ permissions: ['contacts.read'] })
			.where('id', '=', roleA)
			.execute();
		const [partiesSeen, empSeen, clientSeen, patientSeen, financeSeen, rolesSeen] = await Promise.all([
			tx.selectFrom('parties').select('id').where('id', '=', personId).execute(),
			tx.selectFrom('employee_facets').select('id').where('partyId', '=', personId).execute(),
			tx.selectFrom('client_facets').select('id').execute(),
			tx.selectFrom('patient_facets').select('id').execute(),
			tx.selectFrom('finance_facets').select('id').execute(),
			tx.selectFrom('party_roles').select('role').where('partyId', '=', personId).execute(),
		]);
		assert.equal(partiesSeen.length, 1);
		assert.equal(empSeen.length, 1);
		assert.equal(clientSeen.length, 0);
		assert.equal(patientSeen.length, 0);
		assert.equal(financeSeen.length, 0);
		assert.deepEqual(
			rolesSeen.map((r) => r.role),
			['employee'],
		);

		// 2. Granting spitex.read reveals client_facets but NOT patient_facets.
		await tx
			.updateTable('tenants')
			.set({ enabledModules: ['spitex'] })
			.where('id', '=', tenantA)
			.execute();
		await tx
			.updateTable('roles')
			.set({ permissions: ['contacts.read', 'spitex.read'] })
			.where('id', '=', roleA)
			.execute();
		assert.equal((await tx.selectFrom('client_facets').select('id').execute()).length, 1);
		assert.equal((await tx.selectFrom('patient_facets').select('id').execute()).length, 0);
	});

	// 3. Cross-tenant Composite-FK enforcement raises SQLSTATE 23503.
	const foreignPartyB = randomUUID();
	await owner
		.insertInto('parties')
		.values({ id: foreignPartyB, tenantId: tenantB, kind: 'person', displayName: 'Foreign B' })
		.execute();
	await assert.rejects(
		owner
			.insertInto('party_roles')
			.values({ id: randomUUID(), tenantId: tenantA, partyId: foreignPartyB, role: 'referrer' })
			.execute(),
		(err: { code?: string }) => err.code === '23503',
	);
	await assert.rejects(
		owner
			.insertInto('party_contact_points')
			.values({
				id: randomUUID(),
				tenantId: tenantA,
				partyId: foreignPartyB,
				channel: 'email',
				context: 'private',
				value: 'cross@tenant.ch',
			})
			.execute(),
		(err: { code?: string }) => err.code === '23503',
	);
	await assert.rejects(
		owner
			.insertInto('invoices')
			.values({
				id: randomUUID(),
				tenantId: tenantA,
				number: '2026-9999',
				kind: 'invoice',
				partyId: foreignPartyB,
				issueDate: '2026-11-01',
				dueDate: '2026-12-01',
				status: 'draft',
				lines: '[]',
				payments: '[]',
				notes: '',
				appointmentIds: '[]',
			})
			.execute(),
		(err: { code?: string }) => err.code === '23503',
	);

	// 4. Kind-discriminator Composite-FK rejects inserting into party_people for an organization party.
	await assert.rejects(
		owner
			.insertInto('party_people')
			.values({ id: orgId, tenantId: tenantA, partyId: orgId, kind: 'person', lastName: 'Mismatch' })
			.execute(),
		(err: { code?: string }) => err.code === '23503',
	);
});

it('restricts archive mutations and requires the correct profile for employers and insurers', async () => {
	const access = await sql<{ allowed: boolean }>`SELECT
		has_table_privilege('clinks_api','contracts','DELETE') OR
		has_table_privilege('clinks_api','auth.contract_requests','UPDATE, DELETE') AS allowed`.execute(app);
	assert.equal(access.rows[0].allowed, false);
	const people = [randomUUID(), randomUUID()],
		orgs = [randomUUID(), randomUUID()];
	for (const id of people) {
		await owner.insertInto('parties').values({ id, tenantId: tenantA, kind: 'person' }).execute();
		await owner.insertInto('party_people').values({ id, tenantId: tenantA, partyId: id }).execute();
	}
	for (const id of orgs) {
		await owner.insertInto('parties').values({ id, tenantId: tenantA, kind: 'organization' }).execute();
		await owner.insertInto('party_organizations').values({ id, tenantId: tenantA, partyId: id }).execute();
	}
	for (const [personPartyId, organizationPartyId] of [people, orgs]) {
		await assert.rejects(
			owner
				.insertInto('party_employments')
				.values({ id: randomUUID(), tenantId: tenantA, personPartyId, organizationPartyId })
				.execute(),
			{ code: '23503' },
		);
	}
	await assert.rejects(
		owner
			.insertInto('party_links')
			.values({ id: randomUUID(), tenantId: tenantA, partyId: people[0], linkedPartyId: people[1], kind: 'insurer' })
			.execute(),
		{ code: '23503' },
	);
	const employments = orgs.map(() => randomUUID());
	for (const [index, organizationPartyId] of orgs.entries()) {
		await owner
			.insertInto('party_employments')
			.values({ id: employments[index], tenantId: tenantA, personPartyId: people[0], organizationPartyId })
			.execute();
	}
	for (const employmentId of [null, ...employments]) {
		const row = { tenantId: tenantA, partyId: people[0], employmentId, isPrimary: true };
		await owner
			.insertInto('party_contact_points')
			.values({ ...row, id: randomUUID(), channel: 'email', context: 'private', value: 'example@test.invalid' })
			.execute();
		await owner
			.insertInto('party_addresses')
			.values({ ...row, id: randomUUID(), context: 'private' })
			.execute();
	}
	await owner.deleteFrom('party_employments').where('id', 'in', employments).execute();
	for (const table of ['party_contact_points', 'party_addresses'] as const) {
		const entries = await owner
			.selectFrom(table)
			.select(['employmentId', 'isPrimary'])
			.where('partyId', '=', people[0])
			.execute();
		assert.equal(entries.length, 3);
		assert.ok(entries.every((e) => e.employmentId === null));
		assert.equal(entries.filter((e) => e.isPrimary).length, 1);
	}
});

it('restricts universal contracts by scope, protects own HR access and keeps clinical records outside documents', async () => {
	const userId = randomUUID(),
		roleId = randomUUID(),
		subject = randomUUID(),
		unrelated = randomUUID();
	await owner
		.insertInto('users')
		.values({ id: userId, email: 'contract-reader@example.invalid', globalRole: null, emailVerifiedAt: null })
		.execute();
	await owner
		.insertInto('roles')
		.values({ id: roleId, tenantId: tenantA, kind: 'custom', name: 'Contract reader', permissions: ['contacts.read'] })
		.execute();
	await owner.insertInto('memberships').values({ id: randomUUID(), tenantId: tenantA, userId, roleId }).execute();
	await owner
		.insertInto('parties')
		.values([subject, unrelated].map((id) => ({ id, tenantId: tenantA, kind: 'person' as const })))
		.execute();
	await owner
		.insertInto('employee_facets')
		.values({ id: randomUUID(), tenantId: tenantA, partyId: subject, userId })
		.execute();
	const scopes = ['general', 'physio', 'spitex', 'hr', 'finance'] as const;
	const records = scopes.map((scope) => ({
		id: randomUUID(),
		tenantId: tenantA,
		scope,
		partyId: unrelated,
		kind: 'editor' as const,
		title: scope,
		locale: 'de-CH' as const,
		fieldsSnapshot: '[]',
		expiresAt: new Date(),
	}));
	const ownHr = { ...records[3], id: randomUUID(), partyId: subject };
	await owner
		.insertInto('contracts')
		.values([...records, ownHr])
		.execute();
	const read = (tenantId: string) =>
		inScope(app, { tenantId, userId }, (tx) =>
			tx
				.selectFrom('contracts')
				.select('id')
				.where(
					'id',
					'in',
					[...records, ownHr].map((r) => r.id),
				)
				.execute(),
		);
	assert.deepEqual((await read(tenantA)).map((r) => r.id).sort(), [records[0].id, ownHr.id].sort());
	assert.deepEqual(await read(tenantB), []);
	const changed = await inScope(app, { tenantId: tenantA, userId }, (tx) =>
		tx.updateTable('contracts').set({ revokedAt: new Date() }).where('id', '=', ownHr.id).executeTakeFirst(),
	);
	assert.equal(changed.numUpdatedRows, 0n);
	await assert.rejects(
		inScope(app, { tenantId: tenantA, userId }, (tx) =>
			tx
				.insertInto('contractAuditEvents')
				.values({ id: randomUUID(), tenantId: tenantA, contractId: ownHr.id, eventType: 'revoked' })
				.execute(),
		),
		(e: { code?: string }) => e.code === '42501',
	);
	await owner.updateTable('memberships').set({ status: 'inactive' }).where('userId', '=', userId).execute();
	assert.deepEqual(await read(tenantA), []);
	for (const record of [records[1], records[2]])
		await assert.rejects(
			owner.updateTable('contracts').set({ linkedDocumentId: randomUUID() }).where('id', '=', record.id).execute(),
			(e: { code?: string }) => e.code === '23514',
		);
	const access = await sql<{
		denied: boolean;
	}>`SELECT bool_and(NOT has_table_privilege('clinks_sync',name,'SELECT')) as denied FROM unnest(ARRAY['contracts','contract_templates','contract_template_versions','contract_signers','contract_audit_events']) AS t(name)`.execute(
		owner,
	);
	assert.equal(access.rows[0].denied, true);
});

it('isolates booking configuration and holds and arbitrates simultaneous buffered reservations in PostgreSQL', async () => {
	const typeId = randomUUID(),
		holdId = randomUUID();
	const settings = [tenantA, tenantB];
	for (const tenantId of settings) {
		await inScope(app, { tenantId, userId: null }, async (tx) => {
			await sql`insert into booking_settings (id,tenant_id,public_token) values (${tenantId},${tenantId},${randomUUID()})`.execute(
				tx,
			);
			const rows = await tx.selectFrom('bookingSettings').select('tenantId').execute();
			assert.deepEqual(
				rows.map((row) => row.tenantId),
				[tenantId],
			);
		});
	}
	const scope = { tenantId: tenantA, userId: null };
	await inScope(app, scope, async (tx) => {
		await sql`insert into booking_types(id,tenant_id,name,duration_minutes) values(${typeId},${tenantA},'Visit',30)`.execute(
			tx,
		);
		await sql`insert into auth.booking_holds(id,tenant_id,booking_type_id,slots,email_normalized,payload_json,otp_hash,expires_at)
     values (${holdId},${tenantA},${typeId},'[]','test@example.invalid','{}',decode(repeat('00',32),'hex'),now()+interval '10 minutes')`.execute(
			tx,
		);
	});
	const reserve = (from: string, to: string) =>
		inScope(app, scope, (tx) =>
			tx
				.insertInto('auth.bookingSlotReservations')
				.values({
					id: randomUUID(),
					tenantId: tenantA,
					assigneeId: alice,
					holdId,
					effectiveStart: new Date(from),
					effectiveEnd: new Date(to),
					expiresAt: new Date('2026-02-01T08:10Z'),
				})
				.execute(),
		);
	const outcomes = await Promise.allSettled([
		reserve('2026-02-01T09:00Z', '2026-02-01T09:45Z'),
		reserve('2026-02-01T09:35Z', '2026-02-01T10:20Z'),
	]);
	assert.equal(outcomes.filter((o) => o.status === 'fulfilled').length, 1);
	assert.equal(outcomes.find((o) => o.status === 'rejected')?.reason.code, '23P01');
	await inScope(app, { tenantId: tenantB, userId: bob }, async (tx) => {
		assert.deepEqual(await tx.selectFrom('auth.bookingHolds').select('id').execute(), []);
		assert.deepEqual(await tx.selectFrom('auth.bookingSlotReservations').select('id').execute(), []);
	});
	await inScope(app, scope, (tx) =>
		tx
			.updateTable('auth.bookingSlotReservations')
			.set({ releasedAt: new Date() })
			.where('expiresAt', '<=', new Date('2026-02-01T08:11Z'))
			.execute(),
	);
	await reserve('2026-02-01T09:00Z', '2026-02-01T09:45Z');
	const { rows } = await sql<{
		tablename: string;
	}>`select tablename from pg_publication_tables where pubname='powersync'`.execute(owner);
	for (const name of [
		'booking_settings',
		'booking_types',
		'booking_type_assignees',
		'availability_rules',
		'availability_overrides',
	]) {
		assert.ok(rows.some((row) => row.tablename === name));
		const result = await sql<{
			protected: boolean;
		}>`select relrowsecurity AND relforcerowsecurity as protected from pg_class where oid=${name}::regclass`.execute(
			owner,
		);
		assert.equal(result.rows[0].protected, true);
	}
	assert.ok(
		!rows.some((row) =>
			['booking_holds', 'booking_slot_reservations', 'booking_public_routes'].includes(row.tablename),
		),
	);
});

it('scopes the reserve origin and the private ordered list to the same tenant and visit', async () => {
	const id = randomUUID();
	await owner
		.insertInto('appointments')
		.values({
			id,
			tenantId: tenantA,
			kind: 'spitex',
			status: 'planned',
			title: 'Reserve',
			partyId: null,
			assigneeId: null,
			seriesId: null,
			service: null,
			arrivalWindow: null,
			billedInvoiceId: null,
			startsAt: '2027-03-04T10:00Z',
			endsAt: '2027-03-04T11:00Z',
		})
		.execute();
	await inScope(app, { tenantId: tenantA, userId: null }, async (tx) => {
		await tx.insertInto('spitexVisitReserves').values({ id, tenantId: tenantA, sourceLabel: 'Springer' }).execute();
		await tx
			.insertInto('spitexReserveCandidates')
			.values({ tenantId: tenantA, appointmentId: id, userId: alice, position: 1 })
			.execute();
	});
	await inScope(app, { tenantId: tenantB, userId: null }, async (tx) => {
		assert.equal((await tx.selectFrom('spitexVisitReserves').select('id').where('id', '=', id).execute()).length, 0);
		assert.equal(
			(await tx.deleteFrom('spitexReserveCandidates').where('appointmentId', '=', id).executeTakeFirst())
				.numDeletedRows,
			0n,
		);
	});
	await assert.rejects(
		inScope(app, { tenantId: tenantB, userId: null }, (tx) =>
			tx
				.insertInto('spitexReserveCandidates')
				.values({ tenantId: tenantB, appointmentId: id, userId: bob, position: 2 })
				.execute(),
		),
		{ code: '23503' },
	);
	await assert.rejects(
		inScope(app, { tenantId: tenantA, userId: null }, (tx) =>
			tx
				.insertInto('spitexReserveCandidates')
				.values({ tenantId: tenantA, appointmentId: id, userId: bob, position: 2 })
				.execute(),
		),
		{ code: '23503' },
	);
});

it('enforces the registered media scopes, scoped foreign keys and immutable versions outside PowerSync', async () => {
	const { mediaScopes } = await import('@clinks/domain/media');
	const a = await owner
		.selectFrom('mediaLibraries')
		.select(['id', 'scope'])
		.where('tenantId', '=', tenantA)
		.orderBy('scope')
		.execute();
	assert.deepEqual(
		a.map((r) => r.scope),
		mediaScopes,
	);
	const library = a[0]!;
	const assetId = randomUUID(),
		id = randomUUID();
	await owner
		.insertInto('mediaAssets')
		.values({ id: assetId, tenantId: tenantA, scope: library.scope, libraryId: library.id })
		.execute();
	await assert.rejects(
		owner
			.insertInto('mediaAssets')
			.values({ id: randomUUID(), tenantId: tenantB, scope: library.scope, libraryId: library.id })
			.execute(),
		/foreign key/,
	);
	await assert.rejects(
		owner
			.insertInto('mediaAssets')
			.values({ id: randomUUID(), tenantId: tenantA, scope: 'spitex', libraryId: library.id })
			.execute(),
		/foreign key/,
	);
	await owner
		.insertInto('mediaVersions')
		.values({
			id,
			assetId,
			scope: library.scope,
			tenantId: tenantA,
			title: 'Probe',
			language: 'de',
			durationSeconds: 5,
		})
		.execute();
	await assert.rejects(
		inScope(app, { tenantId: tenantA, userId: alice }, (tx) =>
			tx.updateTable('mediaVersions').set({ title: 'Geändert' }).where('id', '=', id).execute(),
		),
		/permission denied/,
	);
	const isolation = await sql<{ name: string; protected: boolean; replicated: boolean }>`
 SELECT c.relname as name,c.relrowsecurity AND c.relforcerowsecurity AS protected,
 EXISTS (SELECT FROM pg_publication_tables p WHERE p.pubname='powersync' AND p.tablename=c.relname)
 OR has_table_privilege('clinks_sync',c.oid,'select') AS replicated
 FROM pg_class c WHERE c.oid IN ('public.media_libraries'::regclass,'public.media_assets'::regclass,'public.media_versions'::regclass,'auth.media_sources'::regclass,'auth.media_targets'::regclass,'auth.media_blocks'::regclass,'auth.media_copies'::regclass)`.execute(
		owner,
	);
	assert.equal(isolation.rows.length, 7);
	assert.ok(isolation.rows.every((row) => row.protected && !row.replicated));
});

it('isolates the internal order ledger by tenant and recipient', async () => {
	const id = randomUUID();
	const row = {
		id,
		tenantId: tenantA,
		userId: alice,
		orderId: randomUUID(),
		validUntil: '2026-12-31',
		threshold: 30,
		retiredAt: null,
	};
	await inScope(app, { tenantId: tenantA, userId: null }, (tx) =>
		tx.insertInto('auth.orderNotices').values(row).execute(),
	);
	const read = (tenantId: string, userId: string | null) =>
		inScope(app, { tenantId, userId }, (tx) =>
			tx.selectFrom('auth.orderNotices').select('id').where('id', '=', id).execute(),
		);
	assert.deepEqual(await read(tenantA, alice), [{ id }]);
	assert.deepEqual(await read(tenantA, bob), []);
	assert.deepEqual(await read(tenantB, null), []);
	await assert.rejects(
		inScope(app, { tenantId: tenantB, userId: null }, (tx) =>
			tx
				.insertInto('auth.orderNotices')
				.values({ ...row, id: randomUUID(), orderId: randomUUID() })
				.execute(),
		),
		/row-level security/,
	);
	const updated = await inScope(app, { tenantId: tenantB, userId: null }, (tx) =>
		tx.updateTable('auth.orderNotices').set({ retiredAt: new Date() }).where('id', '=', id).executeTakeFirstOrThrow(),
	);
	assert.equal(updated.numUpdatedRows, 0n);
});

it('restricts facet writes to active members with the role rights and keeps staffing reserves private', async () => {
	const person = randomUUID();
	await owner
		.insertInto('parties')
		.values({ id: person, tenantId: tenantA, kind: 'person', displayName: 'Test' })
		.execute();
	await assert.rejects(
		inScope(app, { tenantId: tenantA, userId: bob }, (tx) =>
			tx.insertInto('employee_facets').values({ id: randomUUID(), tenantId: tenantA, partyId: person }).execute(),
		),
		/row-level security/,
	);
	const readerId = randomUUID(),
		readerRole = randomUUID();
	await owner
		.insertInto('users')
		.values({ id: readerId, email: readerId + '@example.test', emailVerifiedAt: null, globalRole: null })
		.execute();
	await owner
		.insertInto('roles')
		.values({ id: readerRole, tenantId: tenantA, name: 'Read only', kind: 'custom', permissions: ['contacts.read'] })
		.execute();
	await owner
		.insertInto('memberships')
		.values({ id: randomUUID(), userId: readerId, tenantId: tenantA, roleId: readerRole, status: 'active' })
		.execute();
	const reader = { tenantId: tenantA, userId: readerId };
	await assert.rejects(
		inScope(app, reader, (tx) =>
			tx.insertInto('employee_facets').values({ id: randomUUID(), tenantId: tenantA, partyId: person }).execute(),
		),
		/row-level security/,
	);
	await owner.insertInto('employee_facets').values({ id: randomUUID(), tenantId: tenantA, partyId: person }).execute();
	await inScope(app, reader, async (tx) => {
		assert.ok(await tx.selectFrom('employee_facets').select('id').where('partyId', '=', person).executeTakeFirst());
		assert.equal(
			(
				await tx
					.updateTable('employee_facets')
					.set({ employeeNumber: 'x' })
					.where('partyId', '=', person)
					.executeTakeFirst()
			).numUpdatedRows,
			0n,
		);
		assert.equal(
			(await tx.deleteFrom('employee_facets').where('partyId', '=', person).executeTakeFirst()).numDeletedRows,
			0n,
		);
	});
	const result = await sql<{
		visible: boolean;
	}>`SELECT bool_or(has_table_privilege('clinks_sync',t,'SELECT')) AS visible
	 FROM unnest(ARRAY['spitex_visit_reserves','spitex_reserve_candidates']) t`.execute(owner);
	assert.equal(result.rows[0]?.visible, false);
});

it('keeps a report reminder private even within a tenant and after an assignment changes', async () => {
	const id = randomUUID();
	const visit = randomUUID();
	await owner
		.insertInto('appointments')
		.values({
			id: visit,
			tenantId: tenantA,
			kind: 'spitex',
			title: 'Internal',
			status: 'done',
			assigneeId: alice,
			startsAt: '2026-10-05T09:00:00Z',
			endsAt: '2026-10-05T09:30:00Z',
		})
		.execute();
	await owner
		.insertInto('tasks')
		.values({
			id,
			tenantId: tenantA,
			reportVisitId: visit,
			reportRecipientId: alice,
			assigneeIds: JSON.stringify([alice]),
			title: 'Reminder',
			description: '',
			status: 'todo',
			priority: 'medium',
			labels: '[]',
			checklist: '[]',
			sortOrder: 0,
		})
		.execute();
	const read = (tenantId: string, userId: string | null) =>
		inScope(app, { tenantId, userId }, (tx) => tx.selectFrom('tasks').select('id').where('id', '=', id).execute());
	assert.deepEqual(await read(tenantA, null), [{ id }]);
	assert.deepEqual(await read(tenantB, null), []);
	assert.deepEqual(await read(tenantA, bob), []);
	assert.deepEqual(await read(tenantB, alice), []);
	await owner.updateTable('appointments').where('id', '=', visit).set({ assigneeId: bob }).execute();
	assert.deepEqual(await read(tenantA, alice), []);
	assert.deepEqual(await read(tenantA, bob), []);
});

it('isolates Spitex work windows by team and tenant and rejects writing for a foreign member', async () => {
	const id = randomUUID();
	const entry = { id, tenantId: tenantA, userId: alice, weekStart: '2026-11-23', windows: '[]' };
	const withAlice = { userId: alice, tenantId: tenantA };
	await inScope(app, withAlice, (tx) => tx.insertInto('spitexWorkWindows').values(entry).execute());
	for (const scope of [
		{ userId: bob, tenantId: tenantB },
		{ userId: bob, tenantId: tenantA },
	]) {
		await inScope(app, scope, async (tx) => {
			assert.deepEqual(await tx.selectFrom('spitexWorkWindows').select('id').where('id', '=', id).execute(), []);
			const change = await tx
				.updateTable('spitexWorkWindows')
				.set({ revision: 2 })
				.where('id', '=', id)
				.executeTakeFirstOrThrow();
			assert.equal(change.numUpdatedRows, 0n);
		});
		await assert.rejects(
			inScope(app, scope, (tx) =>
				tx
					.insertInto('spitexWorkWindows')
					.values({ ...entry, id: randomUUID(), weekStart: '2026-11-30' })
					.execute(),
			),
			/row-level security/,
		);
	}
	await assert.rejects(
		inScope(app, withAlice, (tx) =>
			tx
				.insertInto('spitexWorkWindows')
				.values({ ...entry, id: randomUUID(), userId: bob })
				.execute(),
		),
		/foreign key/,
	);
	await assert.rejects(
		inScope(app, withAlice, (tx) =>
			tx
				.insertInto('spitexWorkWindows')
				.values({ ...entry, id: randomUUID(), weekStart: '2026-11-24' })
				.execute(),
		),
		/check constraint/,
	);
});

it('lets super administrators read tenant metadata and counts without exposing foreign tenant data', async () => {
	const superAdmin = randomUUID();
	const foreignParty = randomUUID();
	await owner
		.insertInto('users')
		.values({ id: superAdmin, email: 'platform@example.ch', globalRole: 'super_administrator', emailVerifiedAt: null })
		.execute();
	await owner
		.insertInto('parties')
		.values({ id: foreignParty, tenantId: tenantB, kind: 'person', displayName: 'Hidden Person' })
		.execute();

	// Regular user sees only their own tenant, zero platform counts, and cannot update another tenant.
	await inScope(app, { tenantId: tenantA, userId: alice }, async (tx) => {
		const visible = await tx.selectFrom('tenants').select('id').execute();
		assert.deepEqual(visible, [{ id: tenantA }]);
		const counts = await sql`SELECT * FROM public.platform_tenant_counts()`.execute(tx);
		assert.deepEqual(counts.rows, []);
		const denied = await tx
			.updateTable('tenants')
			.set({ billingExempt: true })
			.where('id', '=', tenantB)
			.executeTakeFirstOrThrow();
		assert.equal(denied.numUpdatedRows, 0n);
	});

	const expectedMembers = (
		await owner
			.selectFrom('memberships')
			.select((eb) => eb.fn.countAll<string>().as('count'))
			.where('tenantId', '=', tenantB)
			.where('status', '=', 'active')
			.executeTakeFirstOrThrow()
	).count;

	// Super administrator can list all tenant metadata and integer counts, but still sees zero foreign parties.
	await inScope(app, { tenantId: null, userId: superAdmin }, async (tx) => {
		const visible = (await tx.selectFrom('tenants').select('id').execute()).map((row) => row.id);
		assert.ok(visible.includes(tenantA));
		assert.ok(visible.includes(tenantB));
		const counts = (
			await sql<{ tenantId: string; members: number; contacts: number; invoices: number }>`
				SELECT * FROM public.platform_tenant_counts()
			`.execute(tx)
		).rows;
		const rowB = counts.find((row) => row.tenantId === tenantB);
		assert.ok(rowB);
		assert.equal(rowB.members, Number(expectedMembers));
		assert.ok(rowB.contacts >= 1);
		assert.deepEqual(await tx.selectFrom('parties').select('id').where('id', '=', foreignParty).execute(), []);
	});
});
