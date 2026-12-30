import { duringChange } from './concurrent-write.ts';
import assert from 'node:assert/strict';
import { inScope } from '@clinks/db/scope';
import { klvCategories } from '@clinks/domain/care-services';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { uuid } from '../../src/crypto.ts';
import { invoiceRow, personPartyOps } from './fixtures.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
let admin: Awaited<ReturnType<Api['administrator']>>;
let adminId: string;
let staff: { id: string; token: string };
let other: { id: string; token: string };
const client = uuid();
const ownVisit = uuid();
const draftVisit = uuid();

beforeAll(async () => {
	api = await startApi();
	admin = await api.administrator('care-admin@example.ch', 'Spitex Pflege AG');
	adminId = (
		await api.owner
			.selectFrom('memberships')
			.select('userId')
			.where('tenantId', '=', admin.tenantId)
			.executeTakeFirstOrThrow()
	).userId;
	staff = await member('care-staff@example.ch', ['spitex.own.read']);
	other = await member('care-other@example.ch', ['spitex.own.read']);
	await api.owner
		.insertInto('parties')
		.values({ id: client, tenantId: admin.tenantId, kind: 'person', displayName: 'Hedwig Baumann' })
		.execute();
	const created = await write(admin.token, [
		visit(ownVisit, '2026-11-10T08:00:00.000Z'),
		visit(draftVisit, '2026-11-17T08:00:00.000Z'),
		{ op: 'PUT', table: 'spitex_week_releases', id: uuid(), data: { week_start: '2026-11-09', released_by: adminId } },
	]);
	assert.equal(created.status, 200, JSON.stringify(created.body));
});
afterAll(async () => {
	await api?.stop();
});

function write(token: string, ops: unknown[]) {
	return api.client().call('POST', '/sync/write', { token, body: { ops } });
}

async function member(email: string, permissions: string[]) {
	const { browser, token } = await api.signedUp(email);
	const roleId = uuid();
	await api.owner
		.insertInto('roles')
		.values({ id: roleId, tenantId: admin.tenantId, kind: 'custom', name: email, permissions })
		.execute();
	const user = await api.owner.selectFrom('users').select('id').where('email', '=', email).executeTakeFirstOrThrow();
	await api.owner
		.insertInto('memberships')
		.values({ id: uuid(), tenantId: admin.tenantId, userId: user.id, roleId })
		.execute();
	const switched = await browser.call('POST', '/me/tenant', { token, body: { tenantId: admin.tenantId } });
	assert.equal(switched.status, 200, JSON.stringify(switched.body));
	return { id: user.id, token: switched.body.accessToken as string };
}

const visit = (id: string, start: string, partyId = client) => ({
	op: 'PUT',
	table: 'appointments',
	id,
	data: {
		title: 'Pflege',
		kind: 'spitex',
		status: 'planned',
		party_id: partyId,
		assignee_id: staff.id,
		starts_at: start,
		ends_at: new Date(Date.parse(start) + 45 * 60_000).toISOString(),
		location: '',
		notes: '',
	},
});

const service = (appointmentId: string, userId: string, minutes = 20, id = uuid()) => ({
	op: 'PUT',
	table: 'visit_services',
	id,
	data: {
		appointment_id: appointmentId,
		party_id: client,
		user_id: userId,
		category: 'b',
		activity: 'Medikamente',
		minutes,
		outside_order: false,
	},
});
const order = (id = uuid()) => ({
	op: 'PUT',
	table: 'care_orders',
	id,
	data: {
		party_id: client,
		doctor: 'Dr. Meier',
		referrer_party_id: null,
		diagnoses: 'Herzinsuffizienz',
		valid_from: '2026-10-01',
		valid_until: '2027-03-31',
		assessed_on: null,
		items: [{ id: 'i1', category: 'b', activity: 'Medikamente', minutesPerMonth: 20 }],
	},
});

describe('Spitex services per visit', () => {
	it('links an immutable care report only to a Spitex visit of that tenant and client', async () => {
		const another = uuid();
		const foreign = await api.administrator('care-report@example.ch', 'Andere Spitex');
		const external = uuid();
		await api.owner
			.insertInto('parties')
			.values([
				{ id: another, tenantId: admin.tenantId, kind: 'person', displayName: 'Andere Person' },
				{ id: external, tenantId: foreign.tenantId, kind: 'person', displayName: 'Extern' },
			])
			.execute();
		const outside = visit(uuid(), '2026-11-20T08:00:00Z', external);
		const physio = visit(uuid(), '2026-11-20T08:00:00Z');
		assert.equal(
			(await write(foreign.token, [{ ...outside, data: { ...outside.data, assignee_id: null } }])).status,
			200,
		);
		assert.equal((await write(admin.token, [{ ...physio, data: { ...physio.data, kind: 'physio' } }])).status, 200);
		const record = {
			op: 'PUT',
			table: 'spitex_notes',
			id: uuid(),
			data: {
				kind: 'spitex',
				party_id: client,
				appointment_id: ownVisit,
				date: '2026-11-10',
				author_id: adminId,
				subjective: '',
				objective: '',
				assessment: 'Befinden stabil',
				plan: '',
			},
		};
		for (const change of [{ party_id: another }, { appointment_id: outside.id }, { appointment_id: physio.id }]) {
			assert.equal((await write(admin.token, [{ ...record, data: { ...record.data, ...change } }])).status, 400);
		}
		assert.equal(
			(await write(staff.token, [{ ...record, data: { ...record.data, author_id: staff.id } }])).status,
			403,
		);
		assert.equal((await write(admin.token, [record])).status, 200);
		assert.equal((await write(admin.token, [record])).status, 200);
		assert.equal(
			(await write(admin.token, [{ ...record, data: { ...record.data, assessment: 'Änderung' } }])).status,
			403,
		);
		assert.equal((await write(admin.token, [{ op: 'DELETE', table: record.table, id: record.id }])).status, 403);
		const saved = await api.owner
			.selectFrom('spitex_notes')
			.selectAll()
			.where('id', '=', record.id)
			.executeTakeFirstOrThrow();
		assert.equal(saved.appointmentId, ownVisit);
		assert.equal(saved.assessment, record.data.assessment);
	});

	it('lets staff record services of their own released visit only', async () => {
		const first = await write(staff.token, [service(ownVisit, staff.id)]);
		assert.equal(first.status, 200, JSON.stringify(first.body));
		// Not someone else's name, not a visit that is not released, not as another staff member.
		assert.equal((await write(staff.token, [service(ownVisit, other.id)])).status, 403);
		assert.equal((await write(staff.token, [service(draftVisit, staff.id)])).status, 403);
		assert.equal((await write(other.token, [service(ownVisit, other.id)])).status, 403);
		// Planners may record for anyone; the client must be the visit's.
		assert.equal((await write(admin.token, [service(draftVisit, staff.id)])).status, 200);
		const wrong = service(ownVisit, staff.id);
		assert.equal((await write(admin.token, [{ ...wrong, data: { ...wrong.data, party_id: uuid() } }])).status, 400);
	});

	it('lets only planners write orders and shows staff the orders of their clients', async () => {
		assert.equal((await write(staff.token, [order()])).status, 403);
		assert.equal((await write(admin.token, [order()])).status, 200);
		const seen = (userId: string) =>
			inScope(api.db, { tenantId: admin.tenantId, userId }, (tx) =>
				tx.selectFrom('care_orders').select('id').execute(),
			);
		assert.equal((await seen(staff.id)).length, 1);
		assert.equal((await seen(other.id)).length, 0);
		const services = (userId: string) =>
			inScope(api.db, { tenantId: admin.tenantId, userId }, (tx) =>
				tx.selectFrom('visit_services').select('userId').execute(),
			);
		assert.ok((await services(staff.id)).every((row) => row.userId === staff.id));
		assert.equal((await services(other.id)).length, 0);
	});

	it('closes a month only with a reason when over the order, and locks its services', async () => {
		const month = (reason: string, id = uuid()) => ({
			op: 'PUT',
			table: 'care_months',
			id,
			data: { party_id: client, month: '2026-11-01', reason },
		});
		// 20 + 20 recorded against 20 ordered: more than 5 % over.
		assert.equal((await write(staff.token, [month('')])).status, 403);
		const refused = await write(admin.token, [month('')]);
		assert.equal(refused.status, 422);
		assert.equal(refused.body.error.code, 'error.ws.care.reason_required');
		const id = uuid();
		assert.equal((await write(admin.token, [month('Zweiter Einsatz nach Sturz', id)])).status, 200);
		const closed = await api.owner
			.selectFrom('care_months')
			.select(['releasedBy'])
			.where('id', '=', id)
			.executeTakeFirstOrThrow();
		assert.equal(closed.releasedBy, adminId);
		const locked = await write(staff.token, [service(ownVisit, staff.id)]);
		assert.equal(locked.status, 409);
		assert.equal(locked.body.error.code, 'error.ws.care.month_closed');
		// Reopening (deleting the close) unlocks it.
		assert.equal((await write(admin.token, [{ op: 'DELETE', table: 'care_months', id }])).status, 200);
		assert.equal((await write(staff.token, [service(ownVisit, staff.id)])).status, 200);
	});

	it('classifies services against the latest valid order and preserves deliberate extras', async () => {
		const latest = order();
		latest.data.valid_from = '2026-11-01';
		latest.data.items[0].activity = 'Kontrolle';
		const expired = order();
		expired.data.valid_until = '2026-11-09';
		assert.equal((await write(admin.token, [latest, expired])).status, 200);
		const ordered = service(ownVisit, staff.id);
		ordered.data.activity = 'Kontrolle';
		const extra = service(ownVisit, staff.id);
		extra.data.activity = 'Kontrolle';
		extra.data.outside_order = true;
		const mismatch = service(ownVisit, staff.id);
		assert.equal((await write(staff.token, [ordered, extra, mismatch])).status, 200);
		const outside = async (id: string) =>
			(
				await api.owner
					.selectFrom('visit_services')
					.select('outsideOrder')
					.where('id', '=', id)
					.executeTakeFirstOrThrow()
			).outsideOrder;
		assert.equal(await outside(ordered.id), false);
		assert.equal(await outside(extra.id), true);
		assert.equal(await outside(mismatch.id), true);
		assert.equal(
			(await write(staff.token, [{ op: 'PATCH', table: 'visit_services', id: ordered.id, data: { category: 'a' } }]))
				.status,
			200,
		);
		assert.equal(await outside(ordered.id), true);
	});
	it.each([
		['2026-11-15T09:00:00Z', '2026-11-10', '2026-11-20', true],
		['2026-11-15T09:00:00Z', '2026-12-01', '2026-12-31', false],
		['2026-10-31T23:30:00Z', '2026-11-01', '2026-11-01', true],
		['2026-11-30T22:30:00Z', '2026-11-30', '2026-11-30', true],
	] as const)(
		'checks the local November visit at %s against the order from %s',
		async (start, from, until, covered) => {
			const partyId = uuid();
			await api.owner
				.insertInto('parties')
				.values({ id: partyId, tenantId: admin.tenantId, kind: 'person', displayName: 'Test November' })
				.execute();
			const appointment = visit(uuid(), start, partyId);
			const prescription = order();
			prescription.data.party_id = partyId;
			prescription.data.valid_from = from;
			prescription.data.valid_until = until;
			prescription.data.items[0].minutesPerMonth = 60;
			const performed = service(appointment.id, staff.id);
			performed.data.party_id = partyId;
			const saved = await write(admin.token, [appointment, prescription, performed]);
			assert.equal(saved.status, 200, JSON.stringify(saved.body));
			const row = await api.owner
				.selectFrom('visit_services')
				.select('outsideOrder')
				.where('id', '=', performed.id)
				.executeTakeFirstOrThrow();
			assert.equal(row.outsideOrder, !covered);
			const close = {
				op: 'PUT',
				table: 'care_months',
				id: uuid(),
				data: { party_id: partyId, month: '2026-11-01', reason: '  ' },
			};
			assert.equal((await write(staff.token, [close])).status, 403);
			const closed = await write(admin.token, [close]);
			assert.equal(closed.status, covered ? 200 : 422, JSON.stringify(closed.body));
			if (!covered) {
				assert.equal(closed.body.error.code, 'error.ws.care.reason_required');
				close.data.reason = 'Verordnung ausstehend';
				assert.equal((await write(admin.token, [close])).status, 200);
			}
			assert.equal(
				(await write(admin.token, [{ op: 'DELETE', table: 'visit_services', id: performed.id }])).status,
				409,
			);
			assert.equal(
				(await write(admin.token, [{ op: 'PATCH', table: 'care_months', id: close.id, data: { reason: 'Neu' } }]))
					.status,
				403,
			);
		},
	);

	it('keeps two distinct orders and protects visits in a closed local month from backdated changes', async () => {
		const partyId = uuid();
		await api.owner
			.insertInto('parties')
			.values({ id: partyId, tenantId: admin.tenantId, kind: 'person', displayName: 'Mira Muster' })
			.execute();
		const once = order();
		Object.assign(once.data, {
			party_id: partyId,
			valid_from: '2026-11-01',
			valid_until: '2026-11-15',
			assessed_on: '2026-11-02',
		});
		const appointment = visit(uuid(), '2026-11-14T23:10:00Z', partyId);
		const performed = service(appointment.id, staff.id);
		performed.data.party_id = partyId;
		const close = {
			op: 'PUT',
			table: 'care_months',
			id: uuid(),
			data: { party_id: partyId, month: '2026-11-01', reason: '' },
		};
		const base = await write(admin.token, [appointment, once, performed, close]);
		assert.equal(base.status, 200, JSON.stringify(base.body));
		const snapshot = async () =>
			Promise.all([
				api.owner.selectFrom('care_orders').selectAll().where('id', '=', once.id).executeTakeFirstOrThrow(),
				api.owner.selectFrom('visit_services').selectAll().where('id', '=', performed.id).executeTakeFirstOrThrow(),
				api.owner.selectFrom('care_months').selectAll().where('id', '=', close.id).executeTakeFirstOrThrow(),
			]);
		const unchanged = await snapshot();
		const follow = order();
		Object.assign(follow.data, {
			party_id: partyId,
			valid_from: '2026-11-16',
			valid_until: '2027-02-15',
			diagnoses: '',
		});
		follow.data.items[0].id = uuid();
		assert.equal((await write(staff.token, [follow])).status, 403);
		const otherPractice = await api.administrator('other-approver664@example.ch', 'Spitex West');
		const cross = await write(otherPractice.token, [{ ...follow, id: uuid() }]);
		assert.ok([400, 403, 409].includes(cross.status), JSON.stringify(cross.body));
		const invalid = { ...follow, data: { ...follow.data, valid_until: '2026-11-12' } };
		assert.equal((await write(admin.token, [invalid])).status, 400);
		assert.equal((await write(admin.token, [follow])).status, 200);
		// Retries use the same UUID. The original order and its services must not be touched.
		assert.equal((await write(admin.token, [follow])).status, 200);
		assert.equal(
			(await api.owner.selectFrom('care_orders').select('id').where('partyId', '=', partyId).execute()).length,
			2,
		);
		for (const op of [
			{ ...follow, id: uuid(), data: { ...follow.data, valid_from: '2026-11-15' } },
			{ op: 'PATCH', table: 'care_orders', id: follow.id, data: { valid_from: '2026-11-15' } },
			{ op: 'PATCH', table: 'care_orders', id: once.id, data: { items: [] } },
			{ op: 'DELETE', table: 'care_orders', id: once.id },
		]) {
			const result = await write(admin.token, [op]);
			assert.equal(result.status, 409, JSON.stringify(result.body));
			assert.equal(result.body.error.code, 'error.ws.care.month_closed');
		}
		assert.deepEqual(await snapshot(), unchanged);
	});

	it('keeps the category CHECK in step with the domain', async () => {
		const result = await sql<{ def: string }>`
			SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
			WHERE conrelid = 'visit_services'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%category%'`.execute(
			api.owner,
		);
		for (const category of klvCategories) assert.match(result.rows[0].def, new RegExp(`'${category}'`));
	});

	it('refuses another tenant', async () => {
		const stranger = await api.administrator('care-stranger@example.ch', 'Andere Spitex');
		assert.notEqual((await write(stranger.token, [service(ownVisit, staff.id)])).status, 200);
		const attempt = {
			op: 'PUT',
			table: 'care_months',
			id: uuid(),
			data: { party_id: client, month: '2026-11-01', reason: 'Test' },
		};
		assert.notEqual((await write(stranger.token, [attempt])).status, 200);
		assert.equal(
			await api.owner.selectFrom('care_months').select('id').where('id', '=', attempt.id).executeTakeFirst(),
			undefined,
		);
	});
	it('serializes a new service with a concurrent month close for the same client', async () => {
		const appointment = visit(uuid(), '2027-02-01T08:00:00.000Z');
		assert.equal((await write(admin.token, [appointment])).status, 200);
		const attempt = service(appointment.id, staff.id);
		const result = await duringChange(
			api.owner,
			async (tx) => {
				await sql`select pg_advisory_xact_lock(hashtextextended(${admin.tenantId + ':care:' + client},0))`.execute(tx);
				await tx
					.insertInto('care_months')
					.values({
						id: uuid(),
						tenantId: admin.tenantId,
						partyId: client,
						month: '2027-02-01',
						reason: 'Freigabe',
						releasedBy: adminId,
						releasedAt: new Date(),
					})
					.execute();
			},
			() => write(admin.token, [attempt]),
		);
		assert.equal(result.status, 409);
		assert.equal(result.body.error.code, 'error.ws.care.month_closed');
		assert.equal(
			await api.owner.selectFrom('visit_services').select('id').where('id', '=', attempt.id).executeTakeFirst(),
			undefined,
		);
	});
});

describe('Spitex visit billing', () => {
	const id = uuid();
	const draft = (ids = [id], party = client) => ({
		op: 'PUT',
		table: 'invoices',
		id: uuid(),
		data: invoiceRow(party, { appointment_ids: JSON.stringify(ids) }),
	});
	const link = (invoiceId: string) => ({
		op: 'PATCH',
		table: 'appointments',
		id,
		data: { billed_invoice_id: invoiceId },
	});

	beforeAll(async () => {
		const appointment = visit(id, '2026-12-10T08:00:00.000Z');
		const response = await write(admin.token, [
			{ ...appointment, data: { ...appointment.data, status: 'done' } },
			service(id, staff.id),
		]);
		assert.equal(response.status, 200, JSON.stringify(response.body));
	});

	it('rejects missing evidence, a different client, insufficient roles and foreign visits', async () => {
		const missing = visit(uuid(), '2026-12-11T07:00:00.000Z');
		assert.equal((await write(admin.token, [{ ...missing, data: { ...missing.data, status: 'done' } }])).status, 200);
		assert.equal((await write(admin.token, [draft([missing.id])])).status, 409);
		const party = personPartyOps();
		const result = await write(admin.token, party.ops);
		assert.equal(result.status, 200, JSON.stringify(result.body));
		assert.equal((await write(admin.token, [draft([id], party.id)])).status, 409);
		assert.equal((await write(admin.token, [draft([id, id])])).status, 409);
		assert.equal((await write(staff.token, [draft()])).status, 403);
		const finance = await member('finance-only@example.ch', ['finance.write', 'finance.read', 'calendar.read']);
		assert.equal((await write(finance.token, [draft()])).status, 403);
		const outside = await api.administrator('foreign-office@example.ch', 'Office AG');
		const remote = personPartyOps();
		assert.equal((await write(outside.token, [...remote.ops, draft([id], remote.id)])).status, 400);
	});

	it('reserves a visit once across concurrent clients, releases on deletion and validates the backlink', async () => {
		const requests = [draft(), draft()];
		const responses = await Promise.all(requests.map((op) => write(admin.token, [op])));
		assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409], JSON.stringify(responses.map((r) => r.body)));
		const [saved] = await api.owner
			.selectFrom('invoices')
			.select('id')
			.where(
				'id',
				'in',
				requests.map((op) => op.id),
			)
			.execute();
		assert.equal(saved.id, requests[responses.findIndex((r) => r.status === 200)].id);
		assert.equal((await write(admin.token, [link(saved.id)])).status, 409);
		assert.equal((await write(admin.token, [{ op: 'DELETE', table: 'invoices', id: saved.id }])).status, 200);
		const next = draft();
		assert.equal((await write(admin.token, [next])).status, 200);
		const issued = await write(admin.token, [
			{ op: 'PATCH', table: 'invoices', id: next.id, data: { status: 'open' } },
			link(next.id),
		]);
		assert.equal(issued.status, 200, JSON.stringify(issued.body));
		assert.equal((await write(admin.token, [draft()])).status, 409);
		const unrelated = draft([]);
		assert.equal((await write(admin.token, [unrelated])).status, 200);
		assert.equal((await write(admin.token, [link(unrelated.id)])).status, 409);
	});
});
