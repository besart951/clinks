import assert from 'node:assert/strict';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { inScope } from '@clinks/db/scope';
import { enqueueMail } from '../../src/services/mail/outbox.ts';
import { uuid, uuidToBase32 } from '../../src/crypto.ts';
import { expireSignUps } from '../../src/services/newsletter/expiry.ts';
import { duringChange } from './concurrent-write.ts';
import { personPartyOps } from './fixtures.ts';
import { unsubscribeToken } from '../../src/services/newsletter/unsubscribe.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
let admin: Awaited<ReturnType<Api['administrator']>>;
let form: { id: string; token: string };
/** The option «Newsletter» of the group «Etiketten», which every new workspace has. */
let newsletter: string;
beforeAll(async () => {
	api = await startApi();
	admin = await api.administrator('newsletter@example.ch', 'Praxis Brief');
	const group = await api.owner
		.selectFrom('contact_label_groups')
		.select('id')
		.where('tenantId', '=', admin.tenantId)
		.where('name', '=', 'Etiketten')
		.executeTakeFirstOrThrow();
	newsletter = uuid();
	await call('POST', '/sync/write', {
		ops: [
			{
				op: 'PUT',
				table: 'contact_labels',
				id: newsletter,
				data: { group_id: group.id, name: 'Newsletter', color: 'blue', position: 0, archived: 0 },
			},
		],
	});
	form = (
		await call('POST', '/mail/newsletter-forms', {
			title: 'Unser Newsletter',
			intro: 'Viermal im Jahr Neuigkeiten aus der Praxis.',
			labels: [newsletter],
			consentText: 'Ich möchte den Newsletter der Praxis Brief per E-Mail erhalten.',
			active: true,
		})
	).body;
});
afterAll(async () => {
	await api?.stop();
});

const call = (method: string, path: string, body?: unknown, token = admin.token) =>
	admin.browser.call(method, path, { token, body });
const visitor = () => api.client();
const signUp = (email: string, extra: Record<string, unknown> = {}) =>
	visitor().call('POST', `/newsletter/forms/${form.token}`, {
		body: { firstName: 'Nina', lastName: 'Frei', email, consent: true, website: '', ...extra },
	});
const confirmToken = (email: string) =>
	decodeURIComponent(/newsletter\/confirm\/([A-Za-z0-9_%-]+)/.exec(api.mailer.last(email).text)![1]);
const partyBy = async (email: string) => {
	const point = await api.owner
		.selectFrom('party_contact_points')
		.select('partyId')
		.where('channel', '=', 'email')
		.where('value', '=', email.toLowerCase())
		.executeTakeFirst();
	if (!point) return undefined;
	const [party, person] = await Promise.all([
		api.owner.selectFrom('parties').selectAll().where('id', '=', point.partyId).executeTakeFirst(),
		api.owner.selectFrom('party_people').selectAll().where('partyId', '=', point.partyId).executeTakeFirst(),
	]);
	return party ? { ...party, firstName: person?.firstName ?? '', lastName: person?.lastName ?? '' } : undefined;
};

async function partyWithEmail(email: string, labels: string[]) {
	const { id, ops } = personPartyOps({ email, labels });
	await call('POST', '/sync/write', { ops });
	return id;
}

async function addAddress(id: string, value: string, context: 'private' | 'business') {
	const pointId = uuid();
	const written = await call('POST', '/sync/write', {
		ops: [
			{
				op: 'PUT',
				table: 'party_contact_points',
				id: pointId,
				data: {
					party_id: id,
					channel: 'email',
					value,
					context,
					employment_id: null,
					label: '',
					is_primary: 1,
				},
			},
		],
	});
	assert.equal(written.status, 200, JSON.stringify(written.body));
	return pointId;
}

describe('double opt-in', () => {
	it('adds the person only once they confirm, with the form’s labels and the text they agreed to', async () => {
		const page = await visitor().call('GET', `/newsletter/forms/${form.token}`);
		assert.deepEqual(page.body, {
			tenantName: 'Praxis Brief',
			title: 'Unser Newsletter',
			intro: 'Viermal im Jahr Neuigkeiten aus der Praxis.',
			consentText: 'Ich möchte den Newsletter der Praxis Brief per E-Mail erhalten.',
		});

		assert.equal((await signUp('bot@example.ch', { website: 'http://spam.example' })).status, 202);
		assert.throws(() => api.mailer.last('bot@example.ch'));

		assert.equal((await signUp('Nina@Example.ch')).status, 202);
		const optin = api.mailer.last('Nina@Example.ch');
		assert.match(optin.subject, /Bitte bestätigen Sie Ihre Anmeldung bei Praxis Brief/);
		assert.equal(await partyBy('nina@example.ch'), undefined);

		const existing = await partyWithEmail('nina@example.ch', []);
		await addAddress(existing, 'work.nina@example.ch', 'business');
		const token = confirmToken('Nina@Example.ch');
		const confirmed = await visitor().call('POST', `/newsletter/confirm/${encodeURIComponent(token)}`);
		assert.deepEqual(confirmed.body, { tenantName: 'Praxis Brief' });
		const nina = (await partyBy('nina@example.ch'))!;
		assert.deepEqual([nina.newsletter, nina.labels, nina.firstName], ['subscribed', [newsletter], 'Lea']);
		assert.equal(nina.id, existing);
		assert.equal(nina.newsletterEmail, 'nina@example.ch');
		const history = (await call('GET', `/parties/${nina.id}/newsletter`)).body;
		assert.equal(history[0].email, 'nina@example.ch');
		assert.deepEqual(
			history.map((entry: { status: string; source: string; consentText: string }) => [
				entry.status,
				entry.source,
				entry.consentText,
			]),
			[['subscribed', 'form', 'Ich möchte den Newsletter der Praxis Brief per E-Mail erhalten.']],
		);
		assert.equal((await visitor().call('POST', `/newsletter/confirm/${encodeURIComponent(token)}`)).status, 410);
	});

	it('gives only labels of the catalog for all contacts', async () => {
		const input = {
			title: 'Zweites Formular',
			intro: '',
			consentText: 'Ich möchte den Newsletter der Praxis Brief per E-Mail erhalten.',
			active: true,
		};
		const unknown = await call('POST', '/mail/newsletter-forms', { ...input, labels: [uuid()] });
		assert.equal(unknown.status, 400);
		assert.equal(unknown.body.error.code, 'error.ws.label_unknown');
	});

	it('deletes sign-ups nobody confirmed within seven days', async () => {
		await signUp('spaet@example.ch');
		const token = confirmToken('spaet@example.ch');
		api.clock.offset = 8 * 24 * 60 * 60_000;
		try {
			assert.equal(await expireSignUps(api.db, new Date(Date.now() + api.clock.offset)), 1);
			const left = await api.owner.selectFrom('newsletterRequests').select('id').execute();
			assert.deepEqual(left, []);
			assert.equal((await visitor().call('POST', `/newsletter/confirm/${encodeURIComponent(token)}`)).status, 410);
		} finally {
			api.clock.offset = 0;
		}
	});

	it('records consent by hand and imports consents for known addresses only', async () => {
		const id = await partyWithEmail('papier@example.ch', []);
		const recorded = await call('POST', `/parties/${id}/newsletter`, {
			status: 'subscribed',
			note: 'Anmeldebogen am Empfang',
		});
		assert.equal(recorded.status, 204);
		await partyWithEmail('import@example.ch', []);
		const imported = await call('POST', '/mail/newsletter-consents/import', {
			emails: ['IMPORT@example.ch', 'fremd@example.ch'],
			note: 'Liste aus dem alten Programm',
		});
		assert.deepEqual(imported.body, { subscribed: 1, unknown: ['fremd@example.ch'] });
		assert.equal((await partyBy('import@example.ch'))!.newsletter, 'subscribed');
	});
});

describe('campaigns', () => {
	let campaignId: string;
	let writer: { token: string };

	it('reaches the subscribed contacts with the label, minus blocked addresses', async () => {
		for (const email of ['ja@example.ch', 'gesperrt@example.ch', 'abgemeldet@example.ch']) {
			const id = await partyWithEmail(email, [newsletter]);
			await call('POST', `/parties/${id}/newsletter`, { status: 'subscribed', note: 'Telefonisch' });
		}
		await partyWithEmail('ohne@example.ch', [newsletter]);
		const removedId = await partyWithEmail('removed.work@example.ch', [newsletter]);
		const personal = await addAddress(removedId, 'removed.private@example.ch', 'private');
		const save = (email?: string) =>
			call('POST', `/parties/${removedId}/newsletter`, { status: 'subscribed', note: 'Am Empfang bestätigt', email });
		assert.equal((await save()).status, 400, 'multiple points require a choice');
		assert.equal((await save('unrelated@example.ch')).status, 400);
		assert.equal((await save('REMOVED.private@example.ch')).status, 204);
		assert.equal(
			(await call('POST', '/sync/write', { ops: [{ op: 'DELETE', table: 'party_contact_points', id: personal }] }))
				.status,
			200,
		);

		const gone = (await partyBy('abgemeldet@example.ch'))!;
		await call('POST', `/parties/${gone.id}/newsletter`, { status: 'unsubscribed', note: 'Telefonisch' });
		await api.owner
			.insertInto('mailSuppressions')
			.values({ tenantId: admin.tenantId, address: 'gesperrt@example.ch', scope: 'all', reason: 'bounced' })
			.execute();

		campaignId = uuid();
		const created = await call('POST', '/sync/write', {
			ops: [
				{
					op: 'PUT',
					table: 'campaigns',
					id: campaignId,
					data: {
						name: 'Winter',
						subject: 'Neuigkeiten für {vorname}',
						preview_text: 'Was im Winter neu ist',
						body: 'Guten Tag {anrede}\n\nNeu bei uns: Rückenkurse am Abend.',
						audience_labels: JSON.stringify([newsletter]),
						// Ignored on upload: the workflow belongs to the server.
						status: 'sent',
					},
				},
			],
		});
		assert.equal(created.status, 200, JSON.stringify(created.body));
		const stored = await api.owner
			.selectFrom('campaigns')
			.selectAll()
			.where('id', '=', campaignId)
			.executeTakeFirstOrThrow();
		assert.equal(stored.status, 'draft');
		// Nina (form), ja@ — not gesperrt@ (bounced), abgemeldet@ (unsubscribed), ohne@ (no consent).
		assert.deepEqual((await call('GET', `/mail/campaigns/${campaignId}/audience`)).body, { count: 2, suppressed: 1 });
	});

	it('needs a second person to approve once two people write mail', async () => {
		assert.equal((await call('POST', `/mail/campaigns/${campaignId}/review`)).status, 204);
		assert.equal((await call('POST', `/mail/campaigns/${campaignId}/approve`)).status, 204, 'alone: own approval');
		assert.equal((await call('POST', `/mail/campaigns/${campaignId}/withdraw`)).status, 204);

		writer = await api.member(admin, 'zweite@example.ch', ['mail.read', 'mail.write', 'contacts.read']);
		assert.equal((await call('POST', `/mail/campaigns/${campaignId}/review`)).status, 204);
		const own = await call('POST', `/mail/campaigns/${campaignId}/approve`);
		assert.equal(own.status, 403);
		assert.equal(own.body.error.code, 'error.ws.campaign_second_person');
		assert.equal((await call('POST', `/mail/campaigns/${campaignId}/approve`, undefined, writer.token)).status, 204);

		const edited = await call('POST', '/sync/write', {
			ops: [{ op: 'PATCH', table: 'campaigns', id: campaignId, data: { body: 'Geändert nach der Freigabe' } }],
		});
		assert.equal(edited.status, 403);
	});

	it('sends one mail per recipient with one-click unsubscribe and nothing that tracks', async () => {
		await call('POST', `/mail/campaigns/${campaignId}/test`);
		assert.match(api.mailer.last('newsletter@example.ch').subject, /^\[Test\] Neuigkeiten für Test$/);

		assert.equal((await call('POST', `/mail/campaigns/${campaignId}/schedule`, { at: null })).status, 204);
		// The next request lets the dispatcher run.
		await call('GET', `/mail/campaigns/${campaignId}/audience`);
		const mail = api.mailer.last('ja@example.ch');
		assert.equal(mail.subject, 'Neuigkeiten für Lea');
		assert.match(mail.text, /^Guten Tag Lea Muster/);
		assert.equal(mail.headers?.['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
		const oneClick = /^<http:\/\/api\.test(\/mail\/unsubscribe\/[^>]+)>$/.exec(mail.headers!['List-Unsubscribe'])![1];
		assert.doesNotMatch(mail.html ?? '', /<img/i);
		assert.match(mail.html ?? '', /href="http:\/\/web\.test\/#\/unsubscribe\/[^"]+"/);
		assert.equal((mail.html ?? '').match(/href="/g)?.length, 1, 'no other (rewritten) links');
		assert.throws(() => api.mailer.last('gesperrt@example.ch'));
		assert.throws(() => api.mailer.last('abgemeldet@example.ch'));
		assert.throws(() => api.mailer.last('ohne@example.ch'));
		assert.throws(() => api.mailer.last('work.nina@example.ch'));
		assert.throws(() => api.mailer.last('removed.work@example.ch'));
		assert.throws(() => api.mailer.last('removed.private@example.ch'));
		assert.equal(api.mailer.last('nina@example.ch').subject, 'Neuigkeiten für Lea');
		const sent = await api.owner
			.selectFrom('campaigns')
			.selectAll()
			.where('id', '=', campaignId)
			.executeTakeFirstOrThrow();
		assert.equal(sent.status, 'sent');
		assert.deepEqual(sent.stats, { recipients: 2, sent: 2, bounced: 0, unsubscribes: 0 });

		// A mail app's one-click POST (RFC 8058); a second one changes nothing.
		const token = oneClick.split('/').at(-1)!;
		for (let round = 0; round < 2; round++)
			assert.equal((await visitor().call('POST', oneClick, { body: undefined })).status, 204);
		assert.equal((await partyBy('ja@example.ch'))!.newsletter, 'unsubscribed');
		const after = await api.owner
			.selectFrom('campaigns')
			.select('stats')
			.where('id', '=', campaignId)
			.executeTakeFirstOrThrow();
		assert.deepEqual(after.stats, { recipients: 2, sent: 2, bounced: 0, unsubscribes: 1 });
		assert.deepEqual((await visitor().call('GET', `/newsletter/unsubscribe/${token}`)).body, {
			tenantName: 'Praxis Brief',
			done: true,
		});
		const opened = await visitor().call('GET', oneClick);
		assert.equal(opened.status, 302);
		assert.equal(opened.headers.get('location'), `http://web.test/#/unsubscribe/${token}`);
		// Change a significant bit of the authentication tag, independent of base64url padding.
		const tagOffset = token.lastIndexOf('.') + 1;
		const tampered = token.slice(0, tagOffset) + (token[tagOffset] === 'A' ? 'B' : 'A') + token.slice(tagOffset + 1);
		assert.equal((await visitor().call('POST', `/mail/unsubscribe/${tampered}`)).status, 404);

		// A pre-migration link refers to the recipient of its campaign even after the contact consented elsewhere.
		const nina = (await partyBy('nina@example.ch'))!;
		const body = [admin.tenantId, nina.id, campaignId].map(uuidToBase32).join('-');
		const legacyToken = body + '-' + api.services.secrets.mac(body, 'unsubscribe');
		assert.equal(
			(
				await call('POST', `/parties/${nina.id}/newsletter`, {
					status: 'subscribed',
					email: 'work.nina@example.ch',
					note: 'Neue ausdrückliche Einwilligung',
				})
			).status,
			204,
		);
		assert.equal((await visitor().call('POST', `/mail/unsubscribe/${legacyToken}`)).status, 204);
		assert.equal((await partyBy('nina@example.ch'))!.newsletterEmail, 'work.nina@example.ch');
		const blocked = await api.owner
			.selectFrom('mailSuppressions')
			.select('address')
			.where('scope', '=', 'newsletter')
			.where('address', 'in', ['nina@example.ch', 'work.nina@example.ch'])
			.execute();
		assert.deepEqual(blocked, [{ address: 'nina@example.ch' }]);
		// A later explicit opt-in to the original address lifts only its own suppression.
		assert.equal(
			(
				await call('POST', `/parties/${nina.id}/newsletter`, {
					status: 'subscribed',
					email: 'nina@example.ch',
					note: 'Neu bestätigt',
				})
			).status,
			204,
		);
		// Deleting the campaign afterwards leaves a null campaignId on unsubscribe rather than breaking on FK/update.
		await api.owner.deleteFrom('campaigns').where('id', '=', campaignId).execute();
		const tokenTwo = /^<http:\/\/api\.test(\/mail\/unsubscribe\/[^>]+)>$/.exec(
			api.mailer.last('nina@example.ch').headers!['List-Unsubscribe'],
		)![1];
		assert.equal((await visitor().call('POST', tokenTwo, { body: undefined })).status, 204);
		assert.equal((await partyBy('nina@example.ch'))!.newsletter, 'unsubscribed');
	});

	it('checks the original destination again after consent changes while a campaign mail is queued', async () => {
		const before = 'queued.private@example.ch';
		const after = 'queued.work@example.ch';
		const id = await partyWithEmail(before, []);
		await addAddress(id, after, 'business');
		const consent = (email: string) =>
			call('POST', `/parties/${id}/newsletter`, { status: 'subscribed', email, note: 'Am Empfang bestätigt' });
		assert.equal((await consent(before)).status, 204);
		const queued = await inScope(api.db, { tenantId: admin.tenantId, userId: null }, (tx) =>
			enqueueMail(tx, admin.tenantId, {
				kind: 'campaign',
				partyId: id,
				to: before,
				subject: 'Queued before change',
				content: { blocks: [{ kind: 'text', text: 'Newsletter' }] },
				dueAt: new Date(Date.now() + 600_000),
			}),
		);
		assert.equal(queued.suppressed, false);
		assert.equal((await consent(after)).status, 204);
		await api.owner
			.updateTable('auth.mailQueue')
			.set({ dueAt: new Date(0) })
			.where('outboxId', '=', queued.id)
			.execute();
		await call('GET', `/parties/${id}/newsletter`);
		const row = await api.owner
			.selectFrom('mailOutbox')
			.select('status')
			.where('id', '=', queued.id)
			.executeTakeFirstOrThrow();
		assert.equal(row.status, 'suppressed');
		assert.throws(() => api.mailer.last(before));
		assert.throws(() => api.mailer.last(after));
	});

	it('unsubscribes the party a merged one went into', async () => {
		const [keepId, mergedId] = [
			await partyWithEmail('bleibt@example.ch', []),
			await partyWithEmail('doppelt@example.ch', []),
		];
		const consent = { status: 'subscribed', note: 'Anmeldebogen am Empfang' };
		assert.equal((await call('POST', `/parties/${mergedId}/newsletter`, consent)).status, 204);
		// The link in a newsletter that went to the party before it was merged.
		const token = await unsubscribeToken(api.services, {
			tenantId: admin.tenantId,
			partyId: mergedId,
			campaignId: null,
			email: 'doppelt@example.ch',
		});
		assert.equal((await call('POST', '/parties/merge', { keepId, mergeId: mergedId })).status, 200);
		assert.equal((await partyBy('bleibt@example.ch'))!.newsletter, 'subscribed');
		assert.deepEqual((await visitor().call('GET', `/newsletter/unsubscribe/${token}`)).body, {
			tenantName: 'Praxis Brief',
			done: false,
		});
		assert.equal((await visitor().call('POST', `/mail/unsubscribe/${token}`, { body: undefined })).status, 204);
		assert.equal((await partyBy('bleibt@example.ch'))!.newsletter, 'unsubscribed');
		const entries = (await call('GET', `/parties/${keepId}/newsletter`)).body;
		assert(entries.every((entry: { email: string }) => entry.email === 'doppelt@example.ch'));
		const suppressed = await api.owner
			.selectFrom('mailSuppressions')
			.select('address')
			.where('address', 'in', ['bleibt@example.ch', 'doppelt@example.ch'])
			.execute();
		assert.deepEqual(suppressed, [{ address: 'doppelt@example.ch' }]);
	});
});

it('records the wording of each sign-up even when the form changes before confirmation', async () => {
	const initial = {
		title: 'Neues aus der Praxis',
		intro: '',
		labels: [],
		active: true,
		consentText: 'Ich möchte Neuigkeiten per E-Mail erhalten.',
	};
	const edited = { ...initial, consentText: 'Ich möchte Sonderangebote per E-Mail erhalten.' };
	const created = await call('POST', '/mail/newsletter-forms', initial);
	assert.equal(created.status, 201);
	const { id, token } = created.body;
	const request = async (email: string) => {
		const result = await visitor().call('POST', `/newsletter/forms/${token}`, {
			body: { firstName: 'Mia', lastName: 'Kuhn', email, consent: true, website: '' },
		});
		assert.equal(result.status, 202);
	};
	const history = async (email: string) => {
		const link = encodeURIComponent(confirmToken(email));
		assert.equal((await visitor().call('POST', `/newsletter/confirm/${link}`)).status, 200);
		const party = await partyBy(email);
		assert(party);
		return (await call('GET', `/parties/${party.id}/newsletter`)).body[0].consentText;
	};
	await request('initial@example.ch');
	assert.equal((await call('POST', `/mail/newsletter-forms/${id}`, edited)).status, 200);
	await request('edited@example.ch');
	assert.equal(await history('edited@example.ch'), edited.consentText);
	assert.equal(await history('initial@example.ch'), initial.consentText);
});

it('honours a legacy link only while its consent text can still be established', async () => {
	const path = async (email: string) => {
		assert.equal((await signUp(email)).status, 202);
		await api.owner.updateTable('newsletterRequests').set({ consentText: null }).where('email', '=', email).execute();
		return `/newsletter/confirm/${encodeURIComponent(confirmToken(email))}`;
	};
	assert.equal((await visitor().call('POST', await path('legacy@example.ch'))).status, 200);
	const changed = 'legacy-edited@example.ch';
	const staleLink = await path(changed);
	await api.owner
		.updateTable('newsletterForms')
		.set({ consentText: 'Anderer Wortlaut', updatedAt: new Date(Date.now() + 1000) })
		.where('id', '=', form.id)
		.execute();
	assert.equal((await visitor().call('POST', staleLink)).status, 410);
	assert.equal(await partyBy(changed), undefined);
});

it('confirms two links for the same new address without duplicating the contact', async () => {
	const email = 'parallel-signups@example.ch';
	const links: string[] = [];
	for (let index = 0; index < 2; index++) {
		assert.equal((await signUp(email)).status, 202);
		links.push(`/newsletter/confirm/${encodeURIComponent(confirmToken(email))}`);
	}
	assert.notEqual(links[0], links[1]);
	const results = await Promise.all(links.map((link) => visitor().call('POST', link)));
	assert.deepEqual(
		results.map(({ status }) => status),
		[200, 200],
	);
	const points = await api.owner
		.selectFrom('party_contact_points')
		.select('partyId')
		.where('value', '=', email)
		.execute();
	assert.equal(points.length, 1);
});

it('keeps a rescheduled campaign if a dispatcher already claimed the earlier date', async () => {
	const id = uuid();
	const tenantId = admin.tenantId;
	const now = new Date(Date.now() + api.clock.offset);
	const later = new Date(now.getTime() + 60 * 60_000);
	await api.owner
		.insertInto('campaigns')
		.values({
			id,
			tenantId,
			name: 'Rescheduled',
			subject: 'Update',
			previewText: '',
			body: 'News',
			status: 'scheduled',
			scheduledAt: now,
			audienceLabels: JSON.stringify([newsletter]),
		})
		.execute();
	await api.owner.insertInto('auth.campaignQueue').values({ campaignId: id, tenantId, dueAt: now }).execute();
	await duringChange(
		api.owner,
		(tx) => tx.updateTable('campaigns').set({ scheduledAt: later }).where('id', '=', id).execute(),
		() => api.campaignDispatcher.dispatch(),
		(tx) =>
			tx
				.updateTable('auth.campaignQueue')
				.set({ dueAt: later, lockedUntil: null })
				.where('campaignId', '=', id)
				.execute(),
	);
	const campaign = await api.owner
		.selectFrom('campaigns')
		.select(['status', 'sentAt'])
		.where('id', '=', id)
		.executeTakeFirstOrThrow();
	assert.deepEqual(campaign, { status: 'scheduled', sentAt: null });
	assert.deepEqual(
		await api.owner
			.selectFrom('auth.campaignQueue')
			.select(['dueAt', 'lockedUntil'])
			.where('campaignId', '=', id)
			.executeTakeFirst(),
		{ dueAt: later, lockedUntil: null },
	);
	assert.deepEqual(await api.owner.selectFrom('mailOutbox').select('id').where('campaignId', '=', id).execute(), []);
});
