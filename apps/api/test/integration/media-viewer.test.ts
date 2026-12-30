import { duringChange } from './concurrent-write.ts';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { emptyLibrarySettings } from '@clinks/contracts/media-settings';
import { inScope } from '@clinks/db/scope';
import { startApi, type Api } from './harness.ts';
import { personPartyOps } from './fixtures.ts';
import { uuid } from '../../src/crypto.ts';

let api: Api;
let admin: Awaited<ReturnType<Api['administrator']>>;
let other: typeof admin;
type Browser = ReturnType<Api['client']>;
const route = (area = 'physio', tenant = admin.tenantId) => '/public/media/' + tenant + '/' + area + '/viewer';
beforeAll(async () => {
	api = await startApi();
	admin = await api.administrator('media-practice@example.test', 'Testpraxis');
	other = await api.administrator('media-other@example.test', 'Testteam');
	for (const scope of ['physio', 'spitex']) {
		const r = await admin.browser.call('PUT', '/media/' + scope + '/settings', {
			token: admin.token,
			body: {
				...emptyLibrarySettings(),
				personalAssignments: true,
				internalLibrary: true,
				publicCatalog: scope === 'physio',
				sales: scope === 'physio',
			},
		});
		expect(r.status).toBe(200);
	}
});
afterAll(async () => {
	await api?.stop();
});
async function patient(email: string) {
	const { id, ops } = personPartyOps({ email, notes: 'Private fixture only' });
	const r = await admin.browser.call('POST', '/sync/write', {
		token: admin.token,
		body: { ops: [...ops, { op: 'PUT', table: 'party_roles', id: uuid(), data: { party_id: id, role: 'patient' } }] },
	});
	expect(r.status).toBe(200);
	return id;
}
const invite = (partyId: string, email: string) =>
	admin.browser.call('POST', '/media/physio/viewer-invitations', { token: admin.token, body: { partyId, email } });
function invitedToken(email: string) {
	return /[?&]invitation=([A-Za-z0-9_-]+)/.exec(api.mailer.last(email).text)![1];
}
async function code(browser: Browser, email: string, invitation?: string) {
	const sent = await browser.call('POST', route() + '/code', { body: { email, invitation } });
	expect(sent.status).toBe(202);
	return { id: sent.body.id as string, code: api.codeIn(email) };
}
it('keeps a buyer separate from an existing patient until explicit, single-use verification', async () => {
	const email = 'viewer@example.test',
		partyId = await patient(email);
	const buyer = api.client();
	const body = await code(buyer, email);
	const initial = await buyer.call('POST', route() + '/confirm', { body });
	expect(initial.status).toBe(200);
	expect(initial.body).toEqual({
		scope: 'physio',
		tenantId: admin.tenantId,
		viewerId: expect.any(String),
		linkedPatient: false,
		showOrders: true,
	});
	expect(initial.headers.get('cache-control')).toContain('no-store');
	expect(initial.headers.get('set-cookie')).toContain('HttpOnly');
	expect(initial.headers.get('set-cookie')).toContain('Path=/public/media/' + admin.tenantId + '/physio/');
	expect((await buyer.call('GET', route('physio', other.tenantId))).status).toBe(401);
	expect((await buyer.call('GET', route('spitex'))).status).toBe(401);
	expect((await buyer.call('GET', '/media/physio/settings')).status).toBe(401);
	expect(await api.owner.selectFrom('users').select('id').where('email', '=', email).execute()).toHaveLength(0);
	expect((await invite(partyId, email)).status).toBe(204);
	const invitation = invitedToken(email);
	expect(api.mailer.last(email).text).not.toContain('Private fixture');
	const guest = api.client(),
		verified = await code(guest, email, invitation);
	const repeat = await Promise.all([
		guest.call('POST', route() + '/confirm', { body: verified }),
		api.client().call('POST', route() + '/confirm', { body: verified }),
	]);
	expect(repeat.map((x) => x.status).sort()).toEqual([200, 400]);
	const accepted = repeat.find((r) => r.status === 200)!;
	expect(accepted.body).toEqual({ ...initial.body, linkedPatient: true });
	guest.cookie = accepted.headers.get('set-cookie')!.split(';')[0];
	expect((await guest.call('GET', route())).body).toEqual(accepted.body);
	expect((await buyer.call('GET', route())).status).toBe(401);
	const count = api.mailer.sent.length;
	expect((await guest.call('POST', route() + '/code', { body: { email, invitation } })).status).toBe(202);
	expect(api.mailer.sent).toHaveLength(count);
	expect((await guest.call('DELETE', route())).status).toBe(204);
	expect((await guest.call('GET', route())).status).toBe(401);
});
it('requires an unambiguous current address, an unexpired invitation and a bounded verification code', async () => {
	const family = 'shared@example.test',
		first = await patient(family);
	await patient(family);
	expect((await invite(first, family)).status).toBe(409);
	const email = 'late@example.test',
		id = await patient(email);
	expect((await invite(id, email)).status).toBe(204);
	const invitation = invitedToken(email),
		browser = api.client(),
		before = api.mailer.sent.length;
	api.clock.offset = 25 * 3600000;
	try {
		expect((await browser.call('POST', route() + '/code', { body: { email, invitation } })).status).toBe(202);
		expect(api.mailer.sent).toHaveLength(before);
	} finally {
		api.clock.offset = 0;
	}
	const body = await code(browser, email);
	const wrong = body.code === '999999' ? '111111' : '999999';
	for (let i = 0; i < 5; i++)
		expect((await browser.call('POST', route() + '/confirm', { body: { ...body, code: wrong } })).status).toBe(400);
	expect((await browser.call('POST', route() + '/confirm', { body })).status).toBe(400);
});
it('accepts a verified existing account, keeps area sessions independent and immediately enforces employment status', async () => {
	const email = 'patient-account@example.test',
		account = await api.signedUp(email),
		worker = 'worker@example.test',
		member = await api.member(admin, worker, ['spitex.own.read']),
		patientId = await patient(email);
	expect((await invite(patientId, email)).status).toBe(204);
	const invitation = invitedToken(email),
		work = api.client(),
		practice = api.client();
	const verified = await practice.call('POST', route() + '/account', { token: account.token, body: { invitation } });
	expect(verified.status).toBe(200);
	expect(verified.body.linkedPatient).toBe(true);
	expect(
		(await practice.call('POST', route() + '/account', { token: account.token, body: { invitation } })).status,
	).toBe(400);
	const entered = await work.call('POST', route('spitex') + '/account', { token: member.token, body: {} });
	expect(entered.status).toBe(200);
	expect(entered.body.viewerId).not.toBe(verified.body.viewerId);
	expect((await practice.call('DELETE', route())).status).toBe(204);
	expect((await work.call('GET', route('spitex'))).status).toBe(200);
	const { id } = await api.owner.selectFrom('users').select('id').where('email', '=', worker).executeTakeFirstOrThrow();
	const hidden = await inScope(api.db, { userId: id, tenantId: admin.tenantId }, (tx) =>
		tx.selectFrom('auth.mediaViewers').select('id').execute(),
	);
	expect(hidden).toHaveLength(0);
	await api.owner
		.updateTable('memberships')
		.set({ status: 'inactive' })
		.where('userId', '=', id)
		.where('tenantId', '=', admin.tenantId)
		.execute();
	expect((await work.call('GET', route('spitex'))).status).toBe(403);
});

it('only ends the session in the tenant and area named by the sign-out request', async () => {
	const viewer = api.client();
	const body = await code(viewer, 'scoped-logout@example.test');
	const login = await viewer.call('POST', route() + '/confirm', { body });
	expect(login.status).toBe(200);
	const cookie = login.headers.get('set-cookie')!.split(';')[0];
	// Force a cookie onto an unrelated path to test the server independently of the browser's cookie jar.
	for (const path of [route('physio', other.tenantId), route('spitex')]) {
		const unrelated = api.client();
		unrelated.cookie = cookie;
		expect((await unrelated.call('DELETE', path)).status).toBe(204);
		expect((await viewer.call('GET', route())).status).toBe(200);
	}
	expect((await viewer.call('DELETE', route())).status).toBe(204);
	viewer.cookie = cookie;
	expect((await viewer.call('GET', route())).status).toBe(401);
});

it('checks the verification deadline again after waiting for a ticket lock', async () => {
	const viewer = api.client();
	const body = await code(viewer, 'later-code@example.test');
	try {
		const response = await duringChange(
			api.owner,
			(tx) =>
				tx
					.selectFrom('auth.mediaViewerTickets')
					.select('id')
					.where('id', '=', body.id)
					.forUpdate()
					.executeTakeFirstOrThrow(),
			() => viewer.call('POST', route() + '/confirm', { body }),
			async () => {
				api.clock.offset = 11 * 60_000;
			},
		);
		expect(response.status).toBe(400);
		expect(response.headers.get('set-cookie')).toBeNull();
	} finally {
		api.clock.offset = 0;
	}
});

it('cannot consume a parent invitation that expires while a fresh code is checked', async () => {
	const email = 'late-parent@example.test',
		partyId = await patient(email);
	expect((await invite(partyId, email)).status).toBe(204);
	const invitation = invitedToken(email);
	const viewer = api.client();
	try {
		api.clock.offset = 24 * 60 * 60_000 - 2 * 60_000;
		const body = await code(viewer, email, invitation);
		const response = await duringChange(
			api.owner,
			(tx) =>
				tx
					.selectFrom('auth.mediaViewerTickets')
					.select('id')
					.where('partyId', '=', partyId)
					.where('purpose', '=', 'invite')
					.forUpdate()
					.executeTakeFirstOrThrow(),
			() => viewer.call('POST', route() + '/confirm', { body }),
			async () => {
				api.clock.offset += 3 * 60_000;
			},
		);
		expect(response.status).toBe(400);
		expect(response.headers.get('set-cookie')).toBeNull();
		const tickets = await api.owner
			.selectFrom('auth.mediaViewerTickets')
			.select('usedAt')
			.where('partyId', '=', partyId)
			.execute();
		expect(tickets).toHaveLength(2);
		expect(tickets.every((t) => t.usedAt === null)).toBe(true);
	} finally {
		api.clock.offset = 0;
	}
});
