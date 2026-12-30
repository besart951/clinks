import { mailKinds, mailDeliveryStatuses } from '@clinks/domain/mail';
import { sql } from 'kysely';
import assert from 'node:assert/strict';
import MailComposer from 'nodemailer/lib/mail-composer/index.js';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { uuid } from '../../src/crypto.ts';
import { personPartyOps } from './fixtures.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
let admin: Awaited<ReturnType<Api['administrator']>>;
const { id: partyId, ops: partyOps } = personPartyOps();
beforeAll(async () => {
	api = await startApi();
	admin = await api.administrator('compose@example.ch', 'Praxis Post');
	await call('POST', '/sync/write', { ops: partyOps });
});
afterAll(async () => {
	await api?.stop();
});

const call = (method: string, path: string, body?: unknown, token = admin.token) =>
	admin.browser.call(method, path, { token, body });

const send = (input: Record<string, unknown>, token = admin.token) =>
	call('POST', '/mail/send', { senderId: null, attachmentIds: [], replyToId: null, draftId: null, ...input }, token);

describe('sending from the mail module', () => {
	it('keeps the delivery states and supported message kinds in step with both database tables', async () => {
		for (const [table, column, values] of [
			['mail_outbox', 'status', mailDeliveryStatuses],
			['mail_outbox', 'kind', mailKinds],
			['mails', 'delivery', mailDeliveryStatuses],
		] as const) {
			const { rows } = await sql<{ definition: string }>`
            SELECT pg_get_constraintdef(c.oid) AS definition FROM pg_constraint c
            JOIN pg_attribute a ON c.conrelid=a.attrelid AND a.attnum=ANY(c.conkey)
            WHERE c.conrelid=${table}::regclass AND c.contype='c' AND cardinality(c.conkey)=1 AND a.attname=${column}
            `.execute(api.owner);
			const choices = rows.flatMap(({ definition }) => [...definition.matchAll(/'(\w+)'/g)].map((m) => m[1]));
			assert.deepEqual(choices.sort(), [...values].sort(), table + '.' + column);
		}
	});
	it('sends each recipient their own mail with the placeholders filled, filed under «Gesendet»', async () => {
		const sent = await send({
			to: ['lea@example.ch', 'unbekannt@example.ch'],
			subject: 'Termin für {vorname}',
			body: 'Guten Tag {anrede}\n\nIhr Termin ist bestätigt.\n\n{firma}',
		});
		assert.equal(sent.status, 201, JSON.stringify(sent.body));
		assert.equal(sent.body.queued, 2);
		assert.deepEqual([sent.body.suppressed, sent.body.outboxIds.length, sent.body.undoUntil], [[], 2, null]);
		const lea = api.mailer.last('lea@example.ch');
		assert.equal(lea.subject, 'Termin für Lea');
		assert.match(lea.text, /^Guten Tag Lea Muster\n\nIhr Termin ist bestätigt\.\n\nPraxis Post/);
		assert.deepEqual([lea.fromName, lea.replyTo], ['Test Person', 'compose@example.ch']);
		assert.equal(api.mailer.last('unbekannt@example.ch').subject, 'Termin für ');
		const filed = await api.owner
			.selectFrom('mails')
			.select(['folder', 'partyId', 'delivery', 'recipients'])
			.where('subject', 'like', 'Termin für%')
			.orderBy('partyId')
			.execute();
		assert.deepEqual(
			filed.map((row) => [row.folder, row.partyId, row.delivery]),
			[
				['sent', partyId, 'sent'],
				['sent', null, 'sent'],
			],
		);
	});

	it('threads a reply, attaches documents and removes the draft', async () => {
		api.mailbox.deliver(
			await new MailComposer({
				from: 'lea@example.ch',
				to: (await call('POST', '/mail/filing-address')).body.filingAddress,
				subject: 'Frage',
				text: 'Wann?',
				messageId: '<frage-1@example.ch>',
			})
				.compile()
				.build(),
		);
		await api.inbound.poll();
		const question = await api.owner
			.selectFrom('mails')
			.select('id')
			.where('subject', '=', 'Frage')
			.executeTakeFirstOrThrow();
		const draftId = uuid();
		await call('POST', '/sync/write', {
			ops: [
				{
					op: 'PUT',
					table: 'mails',
					id: draftId,
					data: {
						folder: 'drafts',
						sender: 'compose@example.ch',
						from_name: 'Test Person',
						recipients: '["lea@example.ch"]',
						subject: 'Re: Frage',
						body: 'Am Freitag.',
						sent_at: new Date().toISOString(),
						is_read: 1,
						starred: 0,
						party_id: partyId,
					},
				},
			],
		});
		const documentId = uuid();
		await call('POST', '/sync/write', {
			ops: [
				{
					op: 'PUT',
					table: 'documents',
					id: documentId,
					data: {
						name: 'Merkblatt.pdf',
						folder_id: null,
						mime_type: 'application/pdf',
						size: 8,
						data_url: 'data:application/pdf;base64,JVBERi1hYmM=',
						targets: '[]',
						uploaded_by: (await call('GET', '/me')).body.user.id,
					},
				},
			],
		});
		const sent = await send({
			to: ['lea@example.ch'],
			subject: 'Re: Frage',
			body: 'Am Freitag.',
			replyToId: question.id,
			draftId,
			attachmentIds: [documentId],
		});
		assert.equal(sent.status, 201, JSON.stringify(sent.body));
		const reply = api.mailer.last('lea@example.ch');
		assert.deepEqual(reply.headers, { 'In-Reply-To': '<frage-1@example.ch>', References: '<frage-1@example.ch>' });
		assert.deepEqual(
			reply.attachments?.map((file) => [file.filename, file.contentType, Buffer.from(file.content).toString()]),
			[['Merkblatt.pdf', 'application/pdf', '%PDF-abc']],
		);
		assert.equal(
			await api.owner.selectFrom('mails').select('id').where('id', '=', draftId).executeTakeFirst(),
			undefined,
		);
	});

	it('uses business senders only with the right permission and personal ones only for oneself', async () => {
		await call('POST', '/mail/domains', { domain: 'praxis-post.ch', purpose: 'business' });
		const business = (
			await call('POST', '/mail/senders', {
				kind: 'business',
				address: 'info@praxis-post.ch',
				displayName: 'Praxis Post',
				replyTo: null,
				userId: null,
				signature: 'Ihre Praxis Post',
				isDefault: true,
			})
		).body;
		const writer = await api.member(admin, 'schreiber@example.ch', ['mail.read', 'mail.write', 'contacts.read']);
		assert.deepEqual((await call('GET', '/mail/my-senders', undefined, writer.token)).body, []);
		const refused = await send(
			{ to: ['lea@example.ch'], subject: 'x', body: 'y', senderId: business.id },
			writer.token,
		);
		assert.equal(refused.status, 403);

		const office = await api.member(admin, 'office@example.ch', ['mail.read', 'mail.write', 'mail.business']);
		const mine = (await call('GET', '/mail/my-senders', undefined, office.token)).body;
		assert.deepEqual(
			mine.map((sender: { address: string }) => sender.address),
			['info@praxis-post.ch'],
		);
		const sent = await send(
			{ to: ['lea@example.ch'], subject: 'Info', body: 'Hallo', senderId: business.id },
			office.token,
		);
		assert.equal(sent.status, 201, JSON.stringify(sent.body));
		const mail = api.mailer.last('lea@example.ch');
		assert.deepEqual([mail.fromName, mail.replyTo], ['Praxis Post', 'info@praxis-post.ch']);
		assert.match(mail.text, /Ihre Praxis Post/);
	});

	it('files nothing under «Gesendet» that did not go through «Senden»', async () => {
		const fake = {
			folder: 'sent',
			sender: 'compose@example.ch',
			from_name: 'Test Person',
			recipients: '["lea@example.ch"]',
			subject: 'Nie gesendet',
			body: '',
			sent_at: new Date().toISOString(),
			is_read: 1,
			starred: 0,
			party_id: null,
		};
		const written = await call('POST', '/sync/write', { ops: [{ op: 'PUT', table: 'mails', id: uuid(), data: fake }] });
		assert.equal(written.status, 403);
	});

	it('snoozes a mail through sync and brings it back', async () => {
		const id = uuid();
		const until = new Date(Date.now() + 86_400_000).toISOString();
		const row = {
			folder: 'inbox',
			sender: 'lea@example.ch',
			from_name: 'Lea',
			recipients: '["compose@example.ch"]',
			subject: 'Später',
			body: '',
			sent_at: new Date().toISOString(),
			is_read: 1,
			starred: 0,
			party_id: null,
		};
		await call('POST', '/sync/write', { ops: [{ op: 'PUT', table: 'mails', id, data: row }] });
		const snoozed = await call('POST', '/sync/write', {
			ops: [{ op: 'PATCH', table: 'mails', id, data: { snoozed_until: until } }],
		});
		assert.equal(snoozed.status, 200, JSON.stringify(snoozed.body));
		const stored = await api.owner
			.selectFrom('mails')
			.select('snoozedUntil')
			.where('id', '=', id)
			.executeTakeFirstOrThrow();
		assert.equal(new Date(stored.snoozedUntil as unknown as string).toISOString(), until);
		await call('POST', '/sync/write', { ops: [{ op: 'PATCH', table: 'mails', id, data: { snoozed_until: null } }] });
		const back = await api.owner
			.selectFrom('mails')
			.select('snoozedUntil')
			.where('id', '=', id)
			.executeTakeFirstOrThrow();
		assert.equal(back.snoozedUntil, null);
	});

	it('takes a send back while it waits for «undo send», and refuses once it is on its way', async () => {
		api.config.MAIL_UNDO_SECONDS = 10;
		try {
			const sent = await send({ to: ['zurueck@example.ch'], subject: 'Doch nicht', body: 'Entwurf' });
			assert.equal(sent.status, 201, JSON.stringify(sent.body));
			assert.ok(sent.body.undoUntil);
			// The worker ran after the request, but the mail waits.
			assert.equal(api.mailer.sent.filter((mail) => mail.to === 'zurueck@example.ch').length, 0);
			const cancelled = await call('POST', '/mail/send/cancel', { outboxIds: sent.body.outboxIds });
			assert.deepEqual([cancelled.status, cancelled.body], [200, { cancelled: 1 }]);
			const left = await api.owner.selectFrom('mails').select('id').where('subject', '=', 'Doch nicht').execute();
			assert.deepEqual(left, []);

			const later = await send({ to: ['spaeter@example.ch'], subject: 'Geht raus', body: 'Text' });
			api.clock.offset += 11_000;
			await api.mailWorker.drain();
			assert.equal(api.mailer.sent.filter((mail) => mail.to === 'spaeter@example.ch').length, 1);
			const tooLate = await call('POST', '/mail/send/cancel', { outboxIds: later.body.outboxIds });
			assert.equal(tooLate.status, 409);
		} finally {
			api.config.MAIL_UNDO_SECONDS = undefined;
			api.clock.offset = 0;
		}
	});

	it('stops at the daily limit, also for parallel sends', async () => {
		const account = await api.administrator('batch@example.ch', 'Praxis Grenzen');
		const batch = (index: number) =>
			account.browser.call('POST', '/mail/send', {
				token: account.token,
				body: {
					to: Array.from({ length: 20 }, (_, n) => 'limit-' + index + '-' + n + '@example.ch'),
					subject: 's',
					body: 'b',
					senderId: null,
					attachmentIds: [],
					replyToId: null,
					draftId: null,
				},
			});
		const delay = api.config.MAIL_UNDO_SECONDS;
		try {
			// The quota concerns queued mail. Keep the delivery worker out of this race.
			api.config.MAIL_UNDO_SECONDS = 60;
			assert.equal((await batch(0)).status, 201);
			assert.equal((await batch(1)).status, 201);
			const many = await Promise.all(Array.from({ length: 24 }, (_, i) => batch(i + 2)));
			assert.equal(many.filter((response) => response.status === 201).length, 23);
			const refused = many.filter((response) => response.status === 429);
			assert.equal(refused.length, 1);
			assert.equal(refused[0].body.error.code, 'error.ws.mail_limit');
			const rows = await api.owner
				.selectFrom('mailOutbox')
				.select('recipient')
				.where('tenantId', '=', account.tenantId)
				.where('kind', '=', 'personal')
				.execute();
			assert.equal(rows.length, 500);
			assert.equal(new Set(rows.map((row) => row.recipient)).size, 500);
		} finally {
			api.config.MAIL_UNDO_SECONDS = delay;
		}
	});

	it('requires documents.read to attach documents and enforces booked module entitlements on REST routes', async () => {
		const documentId = uuid();
		await call('POST', '/sync/write', {
			ops: [
				{
					op: 'PUT',
					table: 'documents',
					id: documentId,
					data: {
						name: 'vertraulich.txt',
						folder_id: null,
						mime_type: 'text/plain',
						size: 4,
						data_url: `data:text/plain;base64,${Buffer.from('test').toString('base64')}`,
						targets: '[]',
						uploaded_by: (await call('GET', '/me')).body.user.id,
					},
				},
			],
		});
		const senderOnly = await api.member(admin, 'mail-only@example.ch', ['mail.write']);
		const denied = await send(
			{ to: ['lea@example.ch'], subject: 'Leak', body: 'Body', attachmentIds: [documentId] },
			senderOnly.token,
		);
		assert.equal(denied.status, 403);

		const reader = await api.member(admin, 'mail-and-docs@example.ch', ['mail.write', 'documents.read']);
		const allowed = await send(
			{ to: ['lea@example.ch'], subject: 'Ok', body: 'Body', attachmentIds: [documentId] },
			reader.token,
		);
		assert.equal(allowed.status, 201);

		// A tenant without the mail or finance module cannot call their REST endpoints.
		const starter = await api.signedUp('starter-only@example.ch');
		const created = await starter.browser.call('POST', '/tenants', {
			token: starter.token,
			body: { name: 'Starter GmbH', industry: 'services', modules: [] },
		});
		const switched = await starter.browser.call('POST', '/me/tenant', {
			token: starter.token,
			body: { tenantId: created.body.tenantId },
		});
		const starterToken = switched.body.accessToken as string;
		assert.equal(
			(
				await starter.browser.call('POST', '/mail/send', {
					token: starterToken,
					body: {
						senderId: null,
						to: ['lea@example.ch'],
						subject: 'No module',
						body: 'No',
						attachmentIds: [],
						replyToId: null,
						draftId: null,
					},
				})
			).status,
			403,
		);
		assert.equal((await starter.browser.call('GET', '/finance/bank-entries', { token: starterToken })).status, 403);
	});
});
