import assert from 'node:assert/strict';
import { inScope } from '@clinks/db/scope';
import { careGoalStatuses, medicationHandlings } from '@clinks/domain/care-record';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { uuid } from '../../src/crypto.ts';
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
	admin = await api.administrator('record-admin@example.ch', 'Spitex Pflege AG');
	adminId = (
		await api.owner
			.selectFrom('memberships')
			.select('userId')
			.where('tenantId', '=', admin.tenantId)
			.executeTakeFirstOrThrow()
	).userId;
	staff = await member('record-staff@example.ch', ['spitex.own.read']);
	other = await member('record-other@example.ch', ['spitex.own.read']);
	await api.owner
		.insertInto('parties')
		.values({ id: client, tenantId: admin.tenantId, kind: 'person', displayName: 'Hedwig Baumann' })
		.execute();
	const visit = (id: string, start: string) => ({
		op: 'PUT',
		table: 'appointments',
		id,
		data: {
			title: 'Pflege',
			kind: 'spitex',
			status: 'planned',
			party_id: client,
			assignee_id: staff.id,
			starts_at: start,
			ends_at: new Date(Date.parse(start) + 45 * 60_000).toISOString(),
			location: '',
			notes: '',
		},
	});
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

const vital = (appointmentId: string | null, measuredBy: string, systolic = 172, id = uuid()) => ({
	op: 'PUT',
	table: 'vital_signs',
	id,
	data: {
		party_id: client,
		appointment_id: appointmentId,
		measured_at: '2026-11-10T08:20:00.000Z',
		measured_by: measuredBy,
		systolic,
		diastolic: 90,
		pulse: 78,
		weight_grams: null,
		temperature_tenths: null,
		glucose_tenths: null,
		note: '',
	},
});
const wound = uuid();
const entry = (woundId: string, recordedBy: string, appointmentId: string | null = ownVisit) => ({
	op: 'PUT',
	table: 'wound_entries',
	id: uuid(),
	data: {
		wound_id: woundId,
		party_id: client,
		appointment_id: appointmentId,
		recorded_at: '2026-11-10T08:30:00.000Z',
		recorded_by: recordedBy,
		length_mm: 30,
		width_mm: 20,
		condition: 'Granulation',
		material: 'Hydrokolloid',
		change_every_days: 3,
		photo_document_id: null,
	},
});

describe('Spitex care record', () => {
	it('lets planners keep the plan and staff read it for the clients they visit', async () => {
		const plan = await write(admin.token, [
			{
				op: 'PUT',
				table: 'medications',
				id: uuid(),
				data: {
					party_id: client,
					name: 'Torasemid 10 mg',
					form: 'Tablette',
					dose_morning: '1',
					dose_noon: '',
					dose_evening: '',
					dose_night: '',
					as_needed: '',
					handling: 'spitex_prepares',
					prescribed_by: 'Dr. Meier',
					valid_from: '2026-10-01',
					stopped_on: null,
				},
			},
			{
				op: 'PUT',
				table: 'care_goals',
				id: uuid(),
				data: { party_id: client, title: 'Sturzfrei', measures: 'Rollator', status: 'on_track', note: '' },
			},
			{
				op: 'PUT',
				table: 'wounds',
				id: wound,
				data: { party_id: client, location: 'Unterschenkel links', kind: 'Ulcus', since: null, healed_on: null },
			},
		]);
		assert.equal(plan.status, 200, JSON.stringify(plan.body));
		const medication = {
			op: 'PUT',
			table: 'care_goals',
			id: uuid(),
			data: { party_id: client, title: 'x', measures: '', status: 'reached', note: '' },
		};
		assert.equal((await write(staff.token, [medication])).status, 403);
		const seen = (userId: string) =>
			inScope(api.db, { tenantId: admin.tenantId, userId }, async (tx) => ({
				medications: (await tx.selectFrom('medications').select('id').execute()).length,
				goals: (await tx.selectFrom('care_goals').select('id').execute()).length,
				wounds: (await tx.selectFrom('wounds').select('id').execute()).length,
			}));
		assert.deepEqual(await seen(staff.id), { medications: 1, goals: 1, wounds: 1 });
		assert.deepEqual(await seen(other.id), { medications: 0, goals: 0, wounds: 0 });
	});

	it('lets staff record vital signs and wound entries on their own released visit only', async () => {
		const own = await write(staff.token, [vital(ownVisit, staff.id)]);
		assert.equal(own.status, 200, JSON.stringify(own.body));
		assert.equal((await write(staff.token, [vital(ownVisit, other.id)])).status, 403);
		assert.equal((await write(staff.token, [vital(draftVisit, staff.id)])).status, 403);
		assert.equal((await write(staff.token, [vital(null, staff.id)])).status, 400);
		assert.equal((await write(other.token, [vital(ownVisit, other.id)])).status, 403);
		// Planners may record without a visit.
		assert.equal((await write(admin.token, [vital(null, adminId)])).status, 200);
		assert.equal((await write(staff.token, [entry(wound, staff.id)])).status, 200);
		assert.equal((await write(staff.token, [entry(uuid(), staff.id)])).status, 400);
		assert.equal((await write(staff.token, [entry(wound, staff.id, draftVisit)])).status, 403);
	});

	it('accepts mobile SpO2 as the only reading for an assigned visit and rejects out-of-range values', async () => {
		const oxygen = (spo2: number) => ({
			op: 'PUT',
			table: 'vital_signs',
			id: uuid(),
			data: {
				party_id: client,
				appointment_id: ownVisit,
				measured_at: '2026-11-10T08:22:00.000Z',
				measured_by: staff.id,
				spo2,
				note: '',
			},
		});
		const reading = oxygen(98);
		const saved = await write(staff.token, [reading]);
		assert.equal(saved.status, 200, JSON.stringify(saved.body));
		const stored = await api.owner
			.selectFrom('vital_signs')
			.select('spo2')
			.where('id', '=', reading.id)
			.executeTakeFirstOrThrow();
		assert.equal(stored.spo2, 98);
		for (const invalid of [0, 101, 97.5]) assert.equal((await write(staff.token, [oxygen(invalid)])).status, 400);
		assert.equal((await write(other.token, [oxygen(98)])).status, 403);
	});

	it('keeps staff from changing what someone else recorded', async () => {
		const id = uuid();
		assert.equal((await write(admin.token, [vital(null, adminId, 130, id)])).status, 200);
		assert.equal((await write(staff.token, [{ op: 'DELETE', table: 'vital_signs', id }])).status, 403);
	});

	it('refuses vital signs without any value and another tenant', async () => {
		const empty = vital(ownVisit, staff.id);
		const data = { ...empty.data, systolic: null, diastolic: null, pulse: null };
		assert.equal((await write(staff.token, [{ ...empty, data }])).status, 400);
		const stranger = await api.administrator('record-stranger@example.ch', 'Andere Spitex');
		assert.notEqual((await write(stranger.token, [vital(null, adminId)])).status, 200);
	});

	it('keeps the CHECKs in step with the domain', async () => {
		const checks = await sql<{ def: string }>`
			SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
			WHERE conrelid IN ('care_goals'::regclass, 'medications'::regclass) AND contype = 'c'`.execute(api.owner);
		const all = checks.rows.map((row) => row.def).join(' ');
		for (const value of [...careGoalStatuses, ...medicationHandlings]) assert.match(all, new RegExp(`'${value}'`));
	});
});
