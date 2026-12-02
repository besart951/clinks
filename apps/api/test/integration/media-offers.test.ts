import { seedMediaSelling } from './media-commerce-fixture.ts';
import { inScope } from '@clinks/db/scope';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { sql } from 'kysely';
import { startApi, type Api } from './harness.ts';
import { uuid } from '../../src/crypto.ts';
import type { OfferWrite } from '@clinks/contracts/media-offers';
let api: Api, admin: Awaited<ReturnType<Api['administrator']>>, foreign: typeof admin;
const merchant = uuid(),
	foreignMerchant = uuid(),
	video = uuid(),
	programs = [uuid(), uuid()],
	scope = 'physio';
beforeAll(async () => {
	api = await startApi();
	admin = await api.administrator('seller@example.test', 'Practice');
	foreign = await api.administrator('other-seller@example.test', 'Another');
	await seedMediaSelling(api, admin.tenantId, merchant, video, programs);
	await api.owner
		.insertInto('auth.mediaMerchants')
		.values({ id: foreignMerchant, tenantId: foreign.tenantId, scope, seller: 'Second CH', approved: true })
		.execute();
});
afterAll(async () => {
	await api?.stop();
});
it('shows only explicitly sold content, preserves purchased versions on edits, and separates an internal library', async () => {
	const { browser, token, tenantId } = admin,
		path = '/media/physio/offers',
		publicPath = '/public/media/' + tenantId + '/physio/offers';
	const put = (input: OfferWrite) => browser.call('PUT', path, { token, body: input });
	const get = () => browser.call('GET', publicPath);
	const pass: OfferWrite = {
		id: uuid(),
		versionId: uuid(),
		revision: 0,
		merchantId: merchant,
		title: 'Pass',
		terms: '10 Tage',
		amountRappen: 1500,
		unit: 'day',
		units: 10,
		startsAt: null,
		endsAt: null,
		items: [{ id: video, kind: 'video' }],
	};
	expect((await put({ ...pass, merchantId: foreignMerchant })).status).toBe(400);
	expect((await put(pass)).status).toBe(200);
	const sub: OfferWrite = {
		...pass,
		id: uuid(),
		versionId: uuid(),
		title: 'Zwei Programme',
		unit: 'month',
		units: 1,
		items: programs.map((id) => ({ id, kind: 'playlist' })),
	};
	expect((await put(sub)).status).toBe(200);
	const list = await get();
	expect(list.status).toBe(200);
	expect(list.body).toHaveLength(2);
	expect(list.body[1]).toMatchObject({
		title: sub.title,
		amountRappen: 1500,
		checkoutReady: false,
		items: expect.arrayContaining(programs.map((id) => ({ id, kind: 'playlist', title: 'Programm' }))),
	});
	expect(list.body[1]).not.toHaveProperty('merchantId');
	const revised = {
		...sub,
		revision: 1,
		versionId: uuid(),
		amountRappen: 2800,
		items: [{ id: video, kind: 'video' }],
	} as OfferWrite;
	expect((await put(revised)).status).toBe(200);
	expect((await put(revised)).status).toBe(200);
	expect((await put({ ...revised, title: 'Different request' })).status).toBe(409);
	expect(
		await api.owner.selectFrom('mediaOfferItems').select('id').where('offerVersionId', '=', sub.versionId).execute(),
	).toHaveLength(2);
	expect(
		(await browser.call('PUT', path + '/pause', { token, body: { id: sub.id, revision: 2, paused: true } })).status,
	).toBe(200);
	expect((await get()).body.map((x: OfferWrite) => x.id)).toEqual([pass.id]);
	expect((await browser.call('GET', '/public/media/' + tenantId + '/spitex/offers')).body).toEqual([]);
	expect((await browser.call('GET', '/public/media/' + foreign.tenantId + '/physio/offers')).body).toEqual([]);
	await inScope(api.db, { tenantId, userId: null }, (tx) =>
		sql`UPDATE media_editorial_assets SET blocked=true WHERE tenant_id=${tenantId}`.execute(tx),
	);
	expect((await get()).body).toEqual([]);
});
