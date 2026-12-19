import assert from 'node:assert/strict';
import { describe, it } from 'vitest';

import { contactsFromCsv, importedName, parseCsv } from '../src/lib/features/contacts/csv.ts';
import { buildReport } from '../src/lib/features/finance/reports.svelte.ts';
import { activePrescription, prescriptionProgress } from '../src/lib/features/physio/physio.svelte.ts';
import { mentionedPeople } from '../src/lib/features/collaboration/comments.svelte.ts';
import { bundleFor, interpolate } from '@clinks/i18n-types/catalog';
import type { Prescription } from '@clinks/domain/physio';
import type { LabelId } from '@clinks/domain/ids';

describe('contacts import', () => {
	it('parses semicolon CSV with quotes and German headers', () => {
		const rows = parseCsv('Vorname;Nachname;E-Mail;Ort;Merkmale\n"Lea";"Graf; jun.";lea@example.ch;Biel;VIP, Neu\n');
		const vip = 'vip' as LabelId;
		const {
			drafts: [contact],
			unknown,
		} = contactsFromCsv(rows, (name) => (name.toLowerCase() === 'vip' ? vip : undefined));
		assert.equal(contact.lastName, 'Graf; jun.');
		assert.equal(contact.address.city, 'Biel');
		assert.deepEqual(contact.labels, [vip]);
		assert.deepEqual(unknown, ['Neu'], 'names not in the catalog are reported');
	});

	it('reads a person with their employer and an organisation on its own', () => {
		const rows = parseCsv('Vorname,Nachname,Firma,Handy\nLea,Graf,Praxis Linde,079 555 00 00\n,,Kasse Nord,\n');
		const {
			drafts: [person, organization],
		} = contactsFromCsv(rows);
		assert.deepEqual(
			[person.kind, person.employer, person.mobile, importedName(person)],
			['person', 'Praxis Linde', '079 555 00 00', 'Lea Graf'],
		);
		assert.deepEqual(
			[organization.kind, organization.employer, importedName(organization)],
			['organization', '', 'Kasse Nord'],
		);
	});
});

describe('finance report', () => {
	it('splits receivables by age and computes the VAT payable', () => {
		const invoice = (id: string, dueDate: string, vatRate: 810 | 0) => ({
			id,
			number: id,
			status: 'open',
			issueDate: '2026-10-05',
			dueDate,
			reminderLevel: 0,
			reminders: [],
			payments: [],
			lines: [{ description: 'x', quantity: 1, unitPrice: 10000, vatRate }],
		});
		const report = buildReport(
			[invoice('a', '2026-11-30', 810), invoice('b', '2026-10-25', 0)] as never,
			[{ date: '2026-10-10', amount: 10810, vatRate: 810, category: 'material' }] as never,
			'2026-11-21',
		);
		assert.equal(report.quarter.output[0].vat, 810);
		assert.equal(report.quarter.input, 810);
		assert.equal(report.quarter.payable, 0);
		assert.equal(report.months.length, 12);
	});
});

describe('physio', () => {
	it('counts used sessions and warns when few are left', () => {
		const prescription = {
			partyId: 'p',
			issuedOn: '2026-11-01',
			validUntil: '2026-12-31',
			sessionsPrescribed: 3,
		} as never;
		const visit = (date: string) => ({
			partyId: 'p',
			kind: 'physio',
			status: 'done',
			start: `${date}T08:00:00.000Z`,
		});
		const progress = prescriptionProgress(
			prescription,
			[visit('2026-11-03'), visit('2026-11-10'), visit('2026-10-01')] as never,
			'2026-11-21',
		);
		assert.equal(progress.used, 2);
		assert.equal(progress.alert, 'almost_used');
	});
	it('uses the effective prescription through its last day and ignores future replacements', () => {
		const current = {
			partyId: 'p',
			issuedOn: '2026-11-01',
			validUntil: '2026-11-30',
			sessionsPrescribed: 2,
		} as Prescription;
		const next = { ...current, issuedOn: '2026-12-01', validUntil: '2026-12-31' } as typeof current;
		const orders = [current, next];
		assert.equal(activePrescription(orders, current.partyId, '2026-10-31'), null);
		assert.equal(activePrescription(orders, current.partyId, '2026-11-30'), current);
		assert.equal(activePrescription(orders, current.partyId, '2026-12-01'), next);
		assert.equal(activePrescription(orders, current.partyId, '2027-01-01'), null);
		assert.equal(prescriptionProgress(current, [], '2026-11-30').alert, 'almost_used');
		assert.equal(prescriptionProgress(next, [], '2026-11-30').alert, null);
		assert.equal(prescriptionProgress(current, [], '2026-12-01').alert, 'expired');
	});
});

describe('collaboration and i18n', () => {
	it('finds mentioned people by name', () => {
		const people = [
			{ id: 'u1', name: 'Sandra Roth' },
			{ id: 'u2', name: 'Marco Bianchi' },
		] as never;
		assert.deepEqual(mentionedPeople('Bitte @Sandra Roth prüfen', people), ['u1']);
	});

	it('resolves the catalog in both languages and interpolates parameters', () => {
		assert.equal(bundleFor('de-CH').get('ui.ws.module.spitex'), 'Spitex');
		assert.equal(bundleFor('en-US').get('ui.ws.module.spitex'), 'Home care');
		assert.equal(interpolate('{count} offen', { count: 3 }), '3 offen');
	});
});
