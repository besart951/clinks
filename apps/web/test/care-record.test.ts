import { newId } from '@clinks/domain/ids';
import { workspaceSchemas } from '@clinks/contracts/workspace-schemas';
import { parseVital, vitalText } from '../src/lib/features/care/record-fields.ts';
import { expect, it, vi } from 'vitest';
import { CareRecord } from '../src/lib/features/care/care-record.svelte.ts';
import { vitalFields, vitalScales, type VitalValues, type Medication } from '@clinks/domain/care-record';
import { reportSource } from './support/report.ts';

function chart() {
	const { env, source } = reportSource();
	const session = { ...source.session, scopeVersion: 1 };
	const workspace = { ...source, api: env.api, changes: env.db, session };
	const medication = env.db.table('medications')[0];
	expect(medication).toBeDefined();
	const record = new CareRecord(workspace, medication.partyId);
	return { env, session, medication, record };
}
const values: VitalValues = {
	systolic: 121,
	diastolic: 82,
	pulse: null,
	spo2: null,
	weightGrams: null,
	temperatureTenths: null,
	glucoseTenths: null,
};

it('requires the original session even if the same tenant is selected again', async () => {
	const { env, record, session } = chart();
	const create = vi.spyOn(env.api.vitalSigns, 'create');
	session.scopeVersion++;
	await expect(async () => record.actions.addVital(values, '', null)).rejects.toMatchObject({ code: 'unauthorized' });
	expect(create).not.toHaveBeenCalled();
});

it('does not report a successful measurement after sign-out', async () => {
	const { env, record, session } = chart();
	const create = vi.spyOn(env.api.vitalSigns, 'create');
	session.user = null;
	await expect(async () => record.actions.addVital(values, '', null)).rejects.toMatchObject({ code: 'unauthorized' });
	expect(create).not.toHaveBeenCalled();
});

it('uses the service calendar day when stopping medication in a different device zone', async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	try {
		vi.setSystemTime(new Date('2026-06-20T09:10:00Z'));
		const { env, record, medication, session } = chart();
		session.tenant = { ...session.tenant!, timeZone: 'Pacific/Honolulu' };
		const update = vi.spyOn(env.api.medications, 'update').mockResolvedValue(medication);
		await record.actions.stopMedication(medication);
		expect(update).toHaveBeenCalledWith(medication.id, medication.revision, { stoppedOn: '2026-06-19' });
	} finally {
		vi.useRealTimers();
	}
});

it('a stale dialog cannot update another client by id', async () => {
	const { env, record, medication } = chart();
	const update = vi.spyOn(env.api.medications, 'update').mockResolvedValue(medication);
	const other: Medication = {
		...medication,
		partyId: env.db.table('parties').find((p) => p.id !== medication.partyId)!.id,
	};
	await expect(async () => record.actions.stopMedication(other)).rejects.toMatchObject({ code: 'conflict' });
	expect(update).not.toHaveBeenCalled();
});

it('round-trips a stored weight without rounding an unchanged limit to 100 grams', () => {
	for (const value of [60000, 61500, 61530, 61535, 75001, 120999]) {
		expect(parseVital('weightGrams', vitalText('weightGrams', value))).toBe(value);
	}
	expect(parseVital('weightGrams', '61,535')).toBe(61535);
});

it.each([
	{ planning: false, documents: false },
	{ planning: false, documents: true },
	{ planning: true, documents: false },
	{ planning: true, documents: true },
])(
	'only queries clinical notes and images for permitted readers ($planning / $documents)',
	async ({ planning, documents }) => {
		const { record, session, env, medication } = chart();
		session.can = (permission) =>
			permission === 'spitex.read' ? planning : permission === 'documents.read' ? documents : false;
		const images = vi.spyOn(env.api.documents, 'list');
		const notes = vi.spyOn(env.api.spitexNotes, 'list');
		await record.resource.reload(true);
		expect(record.resource.status).toBe('ready');
		expect(images).toHaveBeenCalledTimes(planning && documents ? 1 : 0);
		expect(notes).toHaveBeenCalledTimes(planning ? 1 : 0);
		const data = record.resource.value;
		expect(data.medications.some((m) => m.id === medication.id)).toBe(true);
		for (const row of [
			...data.goals,
			...data.wounds,
			...data.vitals,
			...data.medications,
			...data.notes,
			...data.entries,
		]) {
			expect(row.partyId).toBe(medication.partyId);
		}
	},
);

it('does not leave a previous chart visible after a session switch during a load', async () => {
	const { record, env, session } = chart();
	await record.resource.reload(true);
	expect(record.resource.status).toBe('ready');
	const pending = Promise.withResolvers<Medication[]>();
	vi.spyOn(env.api.medications, 'list').mockReturnValueOnce(pending.promise);
	const late = record.resource.reload(true);
	session.scopeVersion++;
	pending.resolve([]);
	await late;
	expect(record.resource.data).toBeNull();
	expect(record.resource.status).toBe('forbidden');
});

it('uses the same scaling and input boundaries for web text and the sync contract', () => {
	const blank = Object.fromEntries(vitalFields.map((f) => [f, null]));
	const draft = {
		...blank,
		partyId: newId(),
		appointmentId: null,
		measuredAt: '2027-01-12T00:00:00Z',
		measuredBy: newId(),
		note: '',
	};
	for (const field of vitalFields) {
		const { min, max } = vitalScales[field];
		for (const n of [min - 1, min, max, max + 1]) {
			const allowed = n >= min && n <= max;
			const result = workspaceSchemas.vital_signs.safeParse({ ...draft, [field]: n });
			expect(result.success, field + '=' + n).toBe(allowed);
			if (allowed) expect(parseVital(field, vitalText(field, n))).toBe(n);
		}
	}
});
