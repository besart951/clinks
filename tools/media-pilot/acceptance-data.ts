import assert from 'node:assert/strict';
import { newEditorialDraft } from '@clinks/contracts/media-editorial';
import { emptyLibrarySettings } from '@clinks/contracts/media-settings';
import { addDays } from '@clinks/domain/dates';
import { uuid } from '../../apps/api/src/crypto.ts';
import { personPartyOps } from '../../apps/api/test/integration/fixtures.ts';
import type { Api } from '../../apps/api/test/integration/harness.ts';
import type { MediaScope } from '@clinks/domain/media';

export async function syntheticPlan(api: Api, scope: MediaScope) {
	const admin = await api.administrator(
		scope + '-operator@example.test',
		scope === 'physio' ? 'Beispielpraxis' : 'Beispielpflege',
	);
	const { tenantId, token, browser } = admin;
	const staff = (method: string, path: string, body?: unknown) => browser.call(method, path, { token, body });
	assert.equal(
		(
			await staff('PUT', '/media/' + scope + '/settings', {
				...emptyLibrarySettings(),
				internalLibrary: true,
				personalAssignments: true,
				sales: scope === 'physio',
				publicCatalog: scope === 'physio',
			})
		).status,
		200,
	);
	const email = scope + '-recipient@example.test';
	let recipient: string,
		invitation: string | undefined,
		accountCookie: string | null = null;
	if (scope === 'physio') {
		const settings = await staff('GET', '/booking/settings');
		assert.equal(settings.status, 200);
		const { publicToken: _publicToken, ...booking } = settings.body;
		assert.equal(
			(
				await staff('PUT', '/booking/settings', {
					...booking,
					enabled: true,
					slug: 'synthetic-praxis',
					publicPhone: '+41 44 000 00 00',
				})
			).status,
			200,
		);
		assert.equal((await staff('POST', '/booking/types/seed-physio')).body.length, 4);
		const person = personPartyOps({ email, firstName: 'Anna', lastName: 'Beispiel' });
		recipient = person.id;
		assert.equal(
			(
				await staff('POST', '/sync/write', {
					ops: [
						...person.ops,
						{ op: 'PUT', table: 'party_roles', id: uuid(), data: { party_id: recipient, role: 'patient' } },
					],
				})
			).status,
			200,
		);
		assert.equal((await staff('POST', '/media/physio/viewer-invitations', { partyId: recipient, email })).status, 204);
		invitation = /[?&]invitation=([A-Za-z0-9_-]+)/.exec(api.mailer.last(email).text)?.[1];
		assert.ok(invitation);
	} else {
		const colleague = await api.member(admin, email, ['spitex.own.read']);
		recipient = (await api.owner.selectFrom('users').select('id').where('email', '=', email).executeTakeFirstOrThrow())
			.id;
		accountCookie = colleague.browser.cookie;
		assert.ok(accountCookie);
	}
	// A processed synthetic source, published through the real editorial API into two immutable versions.
	const lib = await api.owner
		.selectFrom('mediaLibraries')
		.select('id')
		.where('tenantId', '=', tenantId)
		.where('scope', '=', scope)
		.executeTakeFirstOrThrow();
	const asset = uuid(),
		source = uuid(),
		playlist = uuid();
	await api.owner.insertInto('mediaAssets').values({ id: asset, libraryId: lib.id, tenantId, scope }).execute();
	await api.owner
		.insertInto('mediaVersions')
		.values({
			id: source,
			assetId: asset,
			tenantId,
			scope,
			title: 'Synthetisches Testbild',
			durationSeconds: 4,
			language: 'de-CH',
		})
		.execute();
	await api.owner
		.insertInto('auth.mediaSources')
		.values({ id: source, tenantId, scope, provider: 'ch-s3-hls', providerRef: scope + '/' })
		.execute();
	const root = '/media/' + scope + '/editorial/';
	const clips: string[] = [];
	for (const [index, title] of [
		'Start im Sitzen',
		'Zweite Anleitung mit einem besonders langen Titel für das mobile Gerät',
	].entries()) {
		const draft = {
			...newEditorialDraft(title, source),
			personalEligible: true,
			packageEligible: scope === 'physio',
			publicListing: scope === 'physio' && index === 1,
			freePlayback: scope === 'physio' && index === 1,
		};
		assert.equal((await staff('PUT', root + 'video/' + asset, { revision: index * 2, draft })).status, 200);
		const pub = await staff('POST', root + 'video/' + asset + '/publish', { revision: index * 2 + 1 });
		assert.equal(pub.status, 200);
		clips.push(pub.body.currentVersionId);
	}
	const draft = {
		...newEditorialDraft('Persönliches Programm'),
		personalEligible: true,
		packageEligible: scope === 'physio',
		publicListing: scope === 'physio',
		entries: clips.map((mediaVersionId) => ({ mediaVersionId, pauseSeconds: 0, repetitions: 1 })),
	};
	assert.equal((await staff('PUT', root + 'playlist/' + playlist, { revision: 0, draft })).status, 200);
	const pub = await staff('POST', root + 'playlist/' + playlist + '/publish', { revision: 1 });
	assert.equal(pub.status, 200);
	const target = pub.body.currentVersionId as string,
		planId = uuid();
	const endpoint = '/media/' + scope + '/recipients/' + recipient + '/plans';
	async function assign() {
		const desk = await staff('GET', endpoint);
		assert.equal(desk.status, 200);
		assert.equal(desk.body.verified, true);
		const body = {
			operationId: uuid(),
			planId,
			targets: [{ kind: 'playlist', id: target }],
			instruction: 'Nur für diese Testperson',
			startsOn: desk.body.today,
			through: addDays(desk.body.today, 6),
		};
		assert.equal((await staff('POST', endpoint, body)).status, 204);
	}
	async function revoke() {
		assert.equal(
			(await staff('POST', endpoint + '/' + planId, { operationId: uuid(), revision: 1, action: 'revoke' })).status,
			204,
		);
	}
	async function buy(cookie: string) {
		const merchantId = uuid(),
			id = uuid(),
			versionId = uuid(),
			order = uuid();
		await api.owner
			.insertInto('auth.mediaMerchants')
			.values({
				id: merchantId,
				tenantId,
				scope,
				seller: 'Beispielpraxis CH',
				approved: true,
				checkoutApproved: true,
				paymentAccount: 'acct_local_pilot',
			})
			.execute();
		assert.equal(
			(
				await staff('PUT', '/media/' + scope + '/offers', {
					id,
					versionId,
					merchantId,
					revision: 0,
					unit: 'day',
					units: 1,
					amountRappen: 900,
					title: 'Tagespass',
					terms: 'Synthetischer Prüfkauf',
					items: [{ kind: 'playlist', id: target }],
					startsAt: null,
					endsAt: null,
				})
			).status,
			200,
		);
		const prefix = '/public/media/' + tenantId + '/' + scope;
		const browser = api.client();
		browser.cookie = cookie;
		for (let i = 0; i < 2; i++)
			assert.equal(
				(await browser.call('POST', prefix + '/checkout', { body: { versionId, requestId: order } })).status,
				200,
			);
		assert.equal((await browser.call('GET', prefix + '/orders')).body[0].status, 'pending');
		await api.processMediaPayments();
		assert.equal((await browser.call('GET', prefix + '/orders')).body[0].status, 'active');
	}
	return { scope, tenantId, email, invitation, accountCookie, recipient, planId, target, clips, assign, buy, revoke };
}
