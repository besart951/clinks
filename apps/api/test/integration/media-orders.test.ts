import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { newEditorialDraft } from '@clinks/contracts/media-editorial';
import Stripe from 'stripe';
import { sql } from 'kysely';
import { inScope } from '@clinks/db/scope';
import type { OfferWrite } from '@clinks/contracts/media-offers';
import { uuid, randomToken, hashSecret } from '../../src/crypto.ts';
import { authorizeMediaPlayback } from '../../src/services/media/access.ts';
import { changeMediaGrant } from '../../src/services/media/grants.ts';
import { stripeMediaSandbox, loadMediaPayments } from '../../src/adapters/payments/media-stripe.ts';
import type {
	MediaPaymentGateway,
	CheckoutTerms,
	PaymentSnapshot,
	PaidPeriod,
} from '../../src/services/ports/media-payments.ts';
import { startApi, type Api } from './harness.ts';
import { seedMediaSelling } from './media-commerce-fixture.ts';
const stripe = new Stripe('sk_test_synthetic'),
	secret = 'whsec_synthetic',
	scope = 'physio',
	account = 'acct_synthetic';
const testEvents = stripeMediaSandbox(stripe, secret);
const sessions = new Map<string, { input: CheckoutTerms; state: PaymentSnapshot }>();
let created = 0;
const gateway: MediaPaymentGateway = {
	async create(input) {
		const session = 'cs_' + input.orderId;
		if (!sessions.has(session)) {
			created++;
			sessions.set(session, { input, state: { state: 'pending', periods: [], subscription: null } });
		}
		return { session, url: 'https://checkout.stripe.com/test/' + session };
	},
	async read(input, session) {
		const data = sessions.get(session)!;
		if (data.input.account !== input.account) throw Error('account');
		return data.state;
	},
	async cancel(ac, sub) {
		const s = [...sessions.values()].find((s) => s.input.account === ac && s.state.subscription === sub);
		if (!s) throw Error('order');
		s.state.state = 'ending';
	},
	event: testEvents.event,
};
let api: Api, admin: Awaited<ReturnType<Api['administrator']>>, tenantId: string, prefix: string;
const merchant = uuid(),
	video = uuid(),
	viewerId = uuid(),
	token = randomToken(),
	other = randomToken();
const cookie = (t = token) => ({ Cookie: 'clinks_media_viewer=' + t });
const now = () => new Date(Date.now() + api.clock.offset);
async function event(account: string, ref: string, id = uuid(), signature = true) {
	const raw = JSON.stringify({
		id,
		account,
		type: 'checkout.session.completed',
		livemode: false,
		data: { object: { id: ref } },
	});
	const response = await api.app.request('/webhooks/media-payments', {
		method: 'POST',
		headers: {
			'Stripe-Signature': signature ? stripe.webhooks.generateTestHeaderString({ payload: raw, secret }) : 'invalid',
		},
		body: raw,
	});
	return { status: response.status, id };
}
beforeAll(async () => {
	api = await startApi(undefined, { mediaPayments: gateway });
	admin = await api.administrator('seller-pay@example.test', 'Practice');
	tenantId = admin.tenantId;
	prefix = '/public/media/' + tenantId + '/' + scope;
	await seedMediaSelling(api, tenantId, merchant, video, []);
	await api.owner
		.updateTable('auth.mediaMerchants')
		.set({ paymentAccount: account, checkoutApproved: true })
		.where('id', '=', merchant)
		.execute();
	for (const [v, t] of [
		[viewerId, token],
		[uuid(), other],
	] as const) {
		await api.owner
			.insertInto('auth.mediaViewers')
			.values({ id: v, tenantId, scope, userId: null, partyId: null, email: v + '@example.test', verifiedAt: now() })
			.execute();
		await api.owner
			.insertInto('auth.mediaViewerSessions')
			.values({
				tenantId,
				scope,
				viewerId: v,
				digest: hashSecret(t),
				expiresAt: new Date(+now() + 90 * 86400000),
				accountFamilyId: null,
				accountUserId: null,
			})
			.execute();
	}
});
afterEach(() => {
	api.clock.offset = 0;
});
afterAll(async () => {
	await api?.stop();
});
const call = (method: string, path: string, body?: unknown, t = token) =>
	api.client().call(method, prefix + path, { headers: cookie(t), body });
async function offer(unit: OfferWrite['unit']) {
	const input: OfferWrite = {
		id: uuid(),
		versionId: uuid(),
		merchantId: merchant,
		revision: 0,
		unit,
		units: 1,
		amountRappen: 1900,
		title: 'Private training',
		terms: 'Test terms',
		items: [{ kind: 'video', id: video }],
		startsAt: null,
		endsAt: null,
	};
	expect((await admin.browser.call('PUT', '/media/physio/offers', { token: admin.token, body: input })).status).toBe(
		200,
	);
	return input;
}
const play = (at = now()) =>
	inScope(api.db, { tenantId, userId: null }, (tx) =>
		authorizeMediaPlayback(tx, { tenantId, scope, viewerId, versionId: video }, at),
	);
it('settles signed account-bound evidence once and keeps personal grants when a pass is refunded', async () => {
	const pass = await offer('day'),
		buy = { versionId: pass.versionId, requestId: crypto.randomUUID() };
	expect((await call('POST', '/checkout', buy, 'absent')).status).toBe(401);
	const replies = await Promise.all([
		call('POST', '/checkout', buy),
		call('POST', '/checkout', buy),
		call('POST', '/checkout', { ...buy, requestId: crypto.randomUUID() }),
	]);
	for (const r of replies) expect(r.status).toBe(200);
	const id = replies[0]!.body.orderId,
		session = 'cs_' + id;
	expect(new Set(replies.map((r) => r.body.orderId)).size).toBe(1);
	expect(id[14]).toBe('7');
	expect(id).not.toBe(buy.requestId);
	expect(created).toBe(1);
	const snapshot = sessions.get(session)!;
	expect(Object.values(snapshot.input)).not.toContain(viewerId);
	expect(Object.values(snapshot.input)).not.toContain(pass.title);
	expect((await call('GET', '/orders?payment=success')).body[0].status).toBe('pending');
	expect((await play()).allowed).toBe(false);
	await api.processMediaPayments();
	const from = now(),
		until = new Date(+from + 86400000);
	const period: PaidPeriod = {
		ref: 'ch_A',
		charge: 'ch_A',
		from,
		until,
		receipt: 'https://pay.stripe.com/test/receipt',
		refunded: false,
	};
	snapshot.state = { state: 'active', subscription: null, periods: [period] };
	expect((await event(account, session, uuid(), false)).status).toBe(400);
	await event('acct_unrelated', session);
	await api.processMediaPayments();
	expect((await play()).allowed).toBe(false);
	// The clinician paused new sales after the purchase was accepted.
	await admin.browser.call('PUT', '/media/physio/offers/pause', {
		token: admin.token,
		body: { id: pass.id, revision: 1, paused: true },
	});
	const message = await event(account, session);
	await event(account, session, message.id);
	await api.processMediaPayments();
	expect((await play()).allowed).toBe(true);
	expect((await play(until)).allowed).toBe(false);
	expect((await call('GET', '/orders')).body[0].periods).toHaveLength(1);
	expect((await call('GET', '/orders', undefined, other)).body).toEqual([]);
	expect((await call('GET', '/viewer', undefined, other)).body.showOrders).toBe(true);
	const setSales = (sales: boolean) =>
		api.owner
			.updateTable('mediaLibrarySettings')
			.set({ sales })
			.where('tenantId', '=', tenantId)
			.where('scope', '=', scope)
			.execute();
	await setSales(false);
	try {
		expect((await call('GET', '/viewer')).body.showOrders).toBe(true);
		expect((await call('GET', '/viewer', undefined, other)).body.showOrders).toBe(false);
	} finally {
		await setSales(true);
	}
	await inScope(api.db, { tenantId, userId: null }, (tx) =>
		changeMediaGrant(
			tx,
			{ tenantId, scope, actorId: null },
			{
				action: 'issue',
				operationId: uuid(),
				grantId: uuid(),
				viewerId,
				source: 'personal',
				sourceId: uuid(),
				target: { kind: 'video', id: video },
				startsAt: from.toISOString(),
				endsAt: until.toISOString(),
			},
			now(),
		),
	);
	period.refunded = true;
	snapshot.state.state = 'refunded';
	const { enabledModules } = await api.owner
		.selectFrom('tenants')
		.select('enabledModules')
		.where('id', '=', tenantId)
		.executeTakeFirstOrThrow();
	await api.owner.updateTable('tenants').set({ enabledModules: [] }).where('id', '=', tenantId).execute();
	try {
		// A signed refund must be picked up on the next poll even when the worker clock lags PostgreSQL.
		api.clock.offset -= 60_000;
		expect((await event(account, 'ch_A')).status).toBe(204);
		await api.processMediaPayments();
		expect(
			(
				await api.owner
					.selectFrom('auth.mediaGrants')
					.select('revokedAt')
					.where('viewerId', '=', viewerId)
					.where('source', '=', 'paid')
					.executeTakeFirstOrThrow()
			).revokedAt,
		).toBeTruthy();
	} finally {
		api.clock.offset += 60_000;
		await api.owner.updateTable('tenants').set({ enabledModules }).where('id', '=', tenantId).execute();
	}
	await event(account, session);
	await api.processMediaPayments();
	const grants = await api.owner.selectFrom('auth.mediaGrants').selectAll().where('viewerId', '=', viewerId).execute();
	expect(grants.filter((g) => g.source === 'paid')).toHaveLength(1);
	expect(grants.find((g) => g.source === 'paid')?.revision).toBe(2);
	expect((await play()).allowed).toBe(true);
	expect((await call('GET', '/orders')).body[0].periods[0].refunded).toBe(true);
});
it('opens a fresh checkout once a pending order has passed its payment window', async () => {
	const pass = await offer('day');
	const first = await call('POST', '/checkout', { versionId: pass.versionId, requestId: crypto.randomUUID() });
	expect(first.status).toBe(200);
	const updated = { ...pass, revision: 1, versionId: uuid(), title: 'New booking terms' };
	expect((await admin.browser.call('PUT', '/media/physio/offers', { token: admin.token, body: updated })).status).toBe(
		200,
	);
	expect((await call('POST', '/checkout', { versionId: updated.versionId, requestId: uuid() })).status).toBe(409);
	const session = sessions.get('cs_' + first.body.orderId)!;
	expect(+session.input.expiresAt! - +now()).toBeLessThanOrEqual(23 * 3600000);
	api.clock.offset += 23 * 3600000 + 60000;
	// The provider closed the page with the order; the next attempt must not land on the dead one.
	session.state = { state: 'expired', periods: [], subscription: null };
	const again = await call('POST', '/checkout', { versionId: updated.versionId, requestId: crypto.randomUUID() });
	expect(again.status).toBe(200);
	expect(again.body.orderId).not.toBe(first.body.orderId);
	expect(again.body.url).toContain('checkout.stripe.com');
	const orders = (await call('GET', '/orders')).body as { id: string; status: string }[];
	expect(orders.find((o) => o.id === first.body.orderId)?.status).toBe('expired');
	api.clock.offset -= 23 * 3600000 + 60000;
});
it('recovers missed renewals, handles failure, repayment, cancellation and an abandoned checkout', async () => {
	const abandoned = await offer('day'),
		sub = await offer('month');
	const opened = await call('POST', '/checkout', { versionId: sub.versionId, requestId: crypto.randomUUID() });
	expect(opened.status).toBe(200);
	const id = opened.body.orderId,
		session = 'cs_' + id;
	const s = sessions.get(session)!,
		start = now(),
		end = new Date(+start + 86400000);
	const current: PaidPeriod = { ref: 'in_1', charge: 'ch_1', from: start, until: end, refunded: false, receipt: null };
	s.state = { state: 'active', subscription: 'sub_demo', periods: [current] };
	await api.processMediaPayments();
	expect((await call('GET', '/orders')).body.find((o: { id: string }) => o.id === id).periods).toHaveLength(1);
	const mapping = '/media/physio/offers/subscription';
	const assign = (id: string) =>
		admin.browser.call('PUT', mapping, { token: admin.token, body: { id, revision: 1, enabled: true } });
	expect((await assign(abandoned.id)).status).toBe(409);
	const assigned = await assign(sub.id);
	expect(assigned.status).toBe(200);
	expect(assigned.body.subscriptions).toContainEqual({ id: sub.id, count: 1 });
	expect(assigned.body.playlists).toBeInstanceOf(Array);
	const playlist = uuid(),
		entryId = uuid();
	async function publishVersion(repetitions: number, revision: number, inSubscription = true) {
		const path = '/media/physio/editorial/playlist/' + playlist;
		const draft = {
			...newEditorialDraft('Testprogramm'),
			inSubscription,
			packageEligible: true,
			entries: [{ entryId, mediaVersionId: video, repetitions, pauseSeconds: 15 }],
		};
		expect((await admin.browser.call('PUT', path, { token: admin.token, body: { revision, draft } })).status).toBe(200);
		expect(
			(await admin.browser.call('POST', path + '/publish', { token: admin.token, body: { revision: revision + 1 } }))
				.status,
		).toBe(200);
	}
	await publishVersion(2, 0);
	const startPath = '/viewer/plans/' + playlist + '/training';
	const previous = await call('POST', startPath, { access: 'subscription' });
	expect(previous.status).toBe(200);
	expect(previous.body.clips[0].repetitions).toBe(2);
	expect((await call('POST', startPath, { access: 'subscription' }, other)).status).not.toBe(200);
	await publishVersion(5, 2);
	const resume = { access: 'subscription', resumeId: previous.body.trainingId };
	expect((await call('POST', startPath, resume)).body.clips[0].repetitions).toBe(2);
	const latest = await call('POST', startPath, { access: 'subscription' });
	expect(latest.body.clips[0].repetitions).toBe(5);
	const foreign = await api.administrator('different-practice@example.test', 'Zweite Praxis');
	const hidden = await inScope(api.db, { tenantId: foreign.tenantId, userId: null }, (tx) =>
		sql`SELECT id FROM auth.media_trainings WHERE id=${latest.body.trainingId}`.execute(tx),
	);
	expect(hidden.rows).toHaveLength(0);
	await publishVersion(7, 4, false);
	const currentRun = { access: 'subscription', resumeId: latest.body.trainingId };
	expect((await call('GET', '/viewer/plans')).body).toContainEqual(
		expect.objectContaining({ id: playlist, resumeOnly: true, trainingId: latest.body.trainingId }),
	);
	expect((await call('POST', startPath, currentRun)).body.clips[0].repetitions).toBe(5);
	expect((await call('POST', startPath, { access: 'subscription' })).status).toBe(403);
	expect((await call('POST', startPath, resume)).status).toBe(403);
	api.clock.offset += 86400000 + 3600000;
	expect((await call('POST', startPath, currentRun)).status).not.toBe(200);
	expect((await call('POST', startPath, { access: 'subscription' })).status).not.toBe(200);
	s.state.state = 'past_due';
	await api.processMediaPayments();
	expect((await play()).allowed).toBe(false);
	s.state.periods.push({
		ref: 'in_2',
		charge: 'ch_2',
		from: end,
		until: new Date(+end + 86400000),
		refunded: false,
		receipt: null,
	});
	s.state.state = 'active';
	api.clock.offset += 3600001;
	await api.processMediaPayments();
	expect((await play()).allowed).toBe(true);
	expect((await call('POST', '/orders/' + id + '/cancel', {}, other)).status).toBe(404);
	expect((await call('POST', '/orders/' + id + '/cancel', {})).status).toBe(204);
	expect((await call('POST', '/orders/' + id + '/cancel', {})).status).toBe(204);
	const record = (await call('GET', '/orders')).body.find((o: { id: string }) => o.id === id);
	expect(record.status).toBe('ending');
	expect(record.periods).toHaveLength(2);

	const abort = await call('POST', '/checkout', { versionId: abandoned.versionId, requestId: crypto.randomUUID() });
	expect(abort.status).toBe(200);
	const aid = abort.body.orderId;
	sessions.get('cs_' + aid)!.state = { state: 'expired', periods: [], subscription: null };
	await api.processMediaPayments();
	expect((await call('GET', '/orders')).body.find((o: { id: string }) => o.id === aid).status).toBe('expired');
});
it('keeps the production gateway disabled and rejects live credentials', () => {
	expect(loadMediaPayments({ NODE_ENV: 'production', MEDIA_STRIPE_SANDBOX_KEY: 'sk_test_example' })).toBeUndefined();
	expect(() =>
		loadMediaPayments({ MEDIA_STRIPE_SANDBOX_KEY: 'sk_live_example', MEDIA_STRIPE_SANDBOX_WEBHOOK: 'whsec_example' }),
	).toThrow();
});
