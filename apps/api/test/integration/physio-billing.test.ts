import assert from 'node:assert/strict';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { uuid } from '../../src/crypto.ts';
import { invoiceRow, personPartyOps } from './fixtures.ts';
import { startApi, type Api } from './harness.ts';

let api: Api;
let admin: Awaited<ReturnType<Api['administrator']>>;
let adminId: string;
const patient = personPartyOps({ firstName: 'Anna', lastName: 'Gerber' });
const prescriptionId = uuid();
const settingsId = uuid();

const call = (method: string, path: string, body?: unknown) =>
	admin.browser.call(method, path, { token: admin.token, body });
const write = (ops: unknown[]) => call('POST', '/sync/write', { ops });

beforeAll(async () => {
	api = await startApi();
	admin = await api.administrator('physio-billing@example.ch', 'Stille Physio');
	adminId = (
		await api.owner
			.selectFrom('memberships')
			.select('userId')
			.where('tenantId', '=', admin.tenantId)
			.executeTakeFirstOrThrow()
	).userId;
	assert.equal((await call('POST', '/tenant/settings', { iban: 'CH93 0076 2011 6238 5295 7' })).status, 204);
	const facet = await api.owner
		.selectFrom('employee_facets')
		.select('id')
		.where('userId', '=', adminId)
		.executeTakeFirst();
	assert.ok(facet, 'the administrator has an employee facet');
	patient.ops[1].data.birthday = '1958-04-14';
	const setup = await write([
		...patient.ops,
		{
			op: 'PUT',
			table: 'patient_facets',
			id: patient.id,
			data: {
				party_id: patient.id,
				ahv_number: '756.1234.5678.97',
				insurance_number: '80756000123',
				billing_mode: 'tiers_garant',
				referral_note: '',
			},
		},
		// The administrator's own employee facet: the therapist on the lines.
		{ op: 'PATCH', table: 'employee_facets', id: facet.id, data: { gln: '7601000000019', zsr: 'D654321' } },
		{
			op: 'PUT',
			table: 'prescriptions',
			id: prescriptionId,
			data: {
				party_id: patient.id,
				doctor: 'Dr. med. Urs Meier',
				diagnosis: 'Lumbago',
				tariff: '7301',
				sessions_prescribed: 9,
				issued_on: '2026-11-02',
				valid_until: '2027-02-28',
			},
		},
	]);
	assert.equal(setup.status, 200, JSON.stringify(setup.body));
});
afterAll(async () => {
	await api?.stop();
});

const session = (date: string, code = '7301', unitPrice = code === '7301' ? 6385 : 3190) => ({
	description: code === '7301' ? 'Sitzungspauschale allgemeine Physiotherapie' : 'Zuschlag erste Behandlung',
	quantity: 1,
	unitPrice,
	vatRate: 0,
	tariff: '312',
	code,
	points: code === '7301' ? 48 : 24,
	pointValue: 1330,
	date,
	providerId: adminId,
});
const physioCase = (billingMode = 'tiers_garant') => ({
	law: 'KVG',
	reason: 'disease',
	prescriptionId,
	referrerGln: '',
	diagnosis: 'Lumbago',
	billingMode,
	sex: 'female',
});
const physioInvoice = (lines: unknown[], overrides: Record<string, unknown> = {}) =>
	invoiceRow(patient.id, { lines: JSON.stringify(lines), physio_case: JSON.stringify(physioCase()), ...overrides });

describe('physio billing by tariff', () => {
	it('recomputes tariff lines and refuses manipulated ones', async () => {
		const ok = await write([
			{ op: 'PUT', table: 'invoices', id: uuid(), data: physioInvoice([session('2026-11-10')]) },
		]);
		assert.equal(ok.status, 200, JSON.stringify(ok.body));
		for (const line of [
			session('2026-11-10', '7301', 9000),
			{ ...session('2026-11-10'), points: 60 },
			{ ...session('2026-11-10'), code: '9999' },
		]) {
			const refused = await write([{ op: 'PUT', table: 'invoices', id: uuid(), data: physioInvoice([line]) }]);
			assert.equal(refused.status, 400);
			assert.equal(refused.body.error.code, 'error.ws.physio.line_amount');
		}
	});

	it('issues only when the check passes, and archives the Rückforderungsbeleg', async () => {
		const id = uuid();
		const lines = [session('2026-11-10'), session('2026-11-10', '7350'), session('2026-11-12')];
		assert.equal((await write([{ op: 'PUT', table: 'invoices', id, data: physioInvoice(lines) }])).status, 200);
		// No GLN and ZSR of the practice yet.
		const blocked = await write([{ op: 'PUT', table: 'invoices', id, data: physioInvoice(lines, { status: 'open' }) }]);
		assert.equal(blocked.status, 422, JSON.stringify(blocked.body));
		assert.equal(blocked.body.error.code, 'error.ws.physio.issue_blocked');
		const settings = await write([
			{
				op: 'PUT',
				table: 'physio_tariff_settings',
				id: settingsId,
				data: {
					canton: 'BE',
					gln: '7601000000002',
					zsr: 'C123456',
					point_values: JSON.stringify([{ canton: 'BE', value: 1330, validFrom: '2026-01-01' }]),
				},
			},
		]);
		assert.equal(settings.status, 200, JSON.stringify(settings.body));
		const issued = await write([{ op: 'PUT', table: 'invoices', id, data: physioInvoice(lines, { status: 'open' }) }]);
		assert.equal(issued.status, 200, JSON.stringify(issued.body));
		const row = await api.owner
			.selectFrom('invoices')
			.select(['documentId', 'number'])
			.where('id', '=', id)
			.executeTakeFirstOrThrow();
		const document = await api.owner
			.selectFrom('documents')
			.select(['name', 'locked'])
			.where('id', '=', row.documentId!)
			.executeTakeFirstOrThrow();
		assert.equal(document.name, `Rückforderungsbeleg ${row.number}.pdf`);
		assert.equal(document.locked, true);
		assert.equal(
			(await call('POST', `/finance/invoices/${id}/send`, { to: 'anna@example.ch', method: 'attachment' })).status,
			201,
		);
	});

	it('holds the prescription to its nine sessions across invoices', async () => {
		const many = Array.from({ length: 7 }, (_, index) => session(`2026-11-${String(13 + index).padStart(2, '0')}`));
		const refused = await write([
			{ op: 'PUT', table: 'invoices', id: uuid(), data: physioInvoice(many, { status: 'open' }) },
		]);
		// Two sessions already billed above: 2 + 7 = 9 is fine, one more is not.
		assert.equal(refused.status, 200, JSON.stringify(refused.body));
		const tenth = await write([
			{ op: 'PUT', table: 'invoices', id: uuid(), data: physioInvoice([session('2026-11-25')], { status: 'open' }) },
		]);
		assert.equal(tenth.status, 422);
	});

	it('does not send tiers payant without an intermediary', async () => {
		const id = uuid();
		const data = physioInvoice([session('2026-12-01')], {
			status: 'open',
			physio_case: JSON.stringify({ ...physioCase('tiers_payant'), prescriptionId: null, law: 'VVG' }),
		});
		assert.equal((await write([{ op: 'PUT', table: 'invoices', id, data }])).status, 200);
		const sent = await call('POST', `/finance/invoices/${id}/send`, { to: 'anna@example.ch', method: 'attachment' });
		assert.equal(sent.status, 409);
		assert.equal(sent.body.error.code, 'error.ws.physio.intermediary_needed');
	});
});
