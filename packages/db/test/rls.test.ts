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
		await tx
			.updateTable('roles')
			.set({ permissions: ['contacts.read', 'finance.read'] })
			.where('id', '=', roleA)
			.execute();
		await tx
			.updateTable('tenants')
			.set({ enabledModules: ['finance'] })
			.where('id', '=', tenantA)
			.execute();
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
	const contactId = randomUUID(),
		id = randomUUID();
	await owner
		.insertInto('contacts')
		.values({ id: contactId, tenantId: tenantB, kind: 'person', lastName: 'Muster' })
		.execute();
	await owner
		.insertInto('spitex_visit_needs')
		.values({
			id,
			tenantId: tenantB,
			contactId,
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
	const contactId = randomUUID();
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
	const linkContactId = randomUUID();
	const linkId = randomUUID();
	const billingEventId = `evt_${randomUUID()}`;

	await owner
		.insertInto('contacts')
		.values({ id: contactId, tenantId: tenantB, kind: 'person', lastName: 'Rls' })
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
			contactId,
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
			target: JSON.stringify({ kind: 'contact', id: contactId }),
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
			contactId,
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
			contactId,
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
			contactId,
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
			contactId: null,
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
			contactId,
			status: 'subscribed',
			source: 'form',
			ipHash: null,
			actorId: null,
			campaignId: null,
		})
		.execute();
	await owner
		.insertInto('contacts')
		.values({ id: linkContactId, tenantId: tenantB, kind: 'company', companyName: 'Kasse B' })
		.execute();
	await owner
		.insertInto('contact_roles')
		.values({ id: roleEntryId, tenantId: tenantB, contactId, role: 'referrer' })
		.execute();
	await owner
		.insertInto('contact_label_groups')
		.values({ id: labelGroupId, tenantId: tenantB, name: 'Group B', multiple: false, role: null, position: 0 })
		.execute();
	await owner
		.insertInto('contact_labels')
		.values({ id: labelId, tenantId: tenantB, groupId: labelGroupId, name: 'Opt B', color: 'blue', position: 0 })
		.execute();
	await owner
		.insertInto('contact_links')
		.values({ id: linkId, tenantId: tenantB, contactId, linkedId: linkContactId, kind: 'insurer', role: null })
		.execute();

	const tables = [
		'contacts',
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
		'contact_roles',
		'contact_label_groups',
		'contact_labels',
		'contact_links',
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
	const contactAId = randomUUID();
	await owner
		.insertInto('contacts')
		.values({ id: contactAId, tenantId: tenantA, kind: 'person', lastName: 'Consent' })
		.execute();
	await owner
		.insertInto('newsletterConsents')
		.values({
			id: consentAId,
			tenantId: tenantA,
			contactId: contactAId,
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
});
