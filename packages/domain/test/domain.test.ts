import { CamtError, matchCredit, parseCamt, paymentSuggestions, suggestInvoices } from '../src/finance/camt.ts';
import { readFileSync } from 'node:fs';
import {
	checkRecords,
	domainVerified,
	expectedRecords,
	normalizeDomain,
	senderFits,
} from '../src/mail/mail-domains.ts';
import {
	defaultDelivery,
	defaultInvoiceSettings,
	nextReminder,
	samePostcode,
	needsInvoiceIntermediary,
	prepareReminder,
	statutoryInterestRate,
} from '../src/finance/invoicing.ts';
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import {
	addDays,
	atTime,
	isoWeek,
	isoWeekday,
	minutesToTime,
	monthGrid,
	startOfWeek,
	timeToMinutes,
} from '../src/shared/dates.ts';
import { newId, type AppointmentId, type InvoiceId, type UserId } from '../src/shared/ids.ts';
import { layoutDay } from '../src/calendar/layout.ts';
import {
	effectiveStatus,
	invoiceTotals,
	nextInvoiceNumber,
	roundToFiveRappen,
	vatFromGross,
} from '../src/finance/money.ts';
import { moduleBooked, roleGrants } from '../src/tenancy/permissions.ts';
import { planFor, priceFor } from '../src/tenancy/plans.ts';
import {
	creditorReference,
	formatReference,
	isQrIban,
	isValidReference,
	isValidSwissIban,
	modulo10,
	paymentDetails,
	qrBillPayload,
	qrReference,
} from '../src/finance/qr-bill.ts';
import { formatAddress, splitStreet, streetLine } from '../src/shared/address.ts';
import {
	conflictsFor,
	firstFreeStart,
	planAssignments,
	seriesSlots,
	withinArrivalWindow,
} from '../src/calendar/scheduling.ts';
import type { Appointment } from '../src/calendar/appointments.ts';
import type { Invoice } from '../src/finance/invoices.ts';

function appointment(overrides: Partial<Appointment>): Appointment {
	return {
		id: newId<AppointmentId>(),
		tenantId: 't' as Appointment['tenantId'],
		revision: 1,
		createdAt: '',
		updatedAt: '',
		title: 'Visit',
		kind: 'spitex',
		status: 'planned',
		partyId: null,
		assigneeId: null,
		start: atTime('2026-11-23', '08:00'),
		end: atTime('2026-11-23', '08:30'),
		location: '',
		notes: '',
		seriesId: null,
		service: null,
		arrivalWindow: null,
		billedInvoiceId: null,
		...overrides,
	};
}

describe('money', () => {
	it('sums VAT per rate and rounds the total to five Rappen', () => {
		const totals = invoiceTotals({
			lines: [
				{ description: 'A', quantity: 2, unitPrice: 1000, vatRate: 810 },
				{ description: 'B', quantity: 1, unitPrice: 333, vatRate: 260 },
			],
			payments: [{ date: '2026-01-01', amount: 1000 }],
		});
		assert.equal(totals.net, 2333);
		assert.deepEqual(
			totals.shares.map((share) => [share.rate, share.vat]),
			[
				[810, 162],
				[260, 9],
			],
		);
		assert.equal(totals.gross, roundToFiveRappen(2333 + 162 + 9));
		assert.equal(totals.balance, totals.gross - 1000);
	});

	it('derives overdue, reminded and paid from payments and due date', () => {
		const invoice = {
			status: 'open',
			dueDate: '2026-01-31',
			reminderLevel: 0,
			lines: [{ description: 'A', quantity: 1, unitPrice: 10000, vatRate: 0 }],
			payments: [],
		} as unknown as Invoice;
		assert.equal(effectiveStatus(invoice, '2026-01-15'), 'open');
		assert.equal(effectiveStatus(invoice, '2026-02-02'), 'overdue');
		assert.equal(effectiveStatus({ ...invoice, reminderLevel: 1 }, '2026-02-02'), 'reminded');
		assert.equal(
			effectiveStatus({ ...invoice, payments: [{ date: '2026-01-20', amount: 4000 }] }, '2026-01-21'),
			'partially_paid',
		);
		assert.equal(
			effectiveStatus({ ...invoice, payments: [{ date: '2026-01-20', amount: 10000 }] }, '2026-03-01'),
			'paid',
		);
		assert.equal(effectiveStatus({ ...invoice, status: 'draft' }, '2026-03-01'), 'draft');
	});

	it('numbers invoices per year', () => {
		assert.equal(nextInvoiceNumber([{ number: '2026-0007' }, { number: '2025-0099' }], 2026), '2026-0008');
		assert.equal(nextInvoiceNumber([], 2027), '2027-0001');
	});

	it('extracts input VAT from a gross amount', () => {
		assert.equal(vatFromGross(10810, 810), 810);
	});
});

describe('qr bill', () => {
	it('validates the IBAN checksum', () => {
		assert.equal(isValidSwissIban('CH93 0076 2011 6238 5295 7'), true);
		assert.equal(isValidSwissIban('CH94 0076 2011 6238 5295 7'), false);
		assert.equal(isValidSwissIban('DE89 3704 0044 0532 0130 00'), false);
	});

	it('builds an SPC 0200 payload with amount and message', () => {
		const payload = qrBillPayload({
			iban: 'CH93 0076 2011 6238 5295 7',
			creditor: {
				name: 'Stille Physio',
				address: { street: 'Zentralplatz', houseNumber: '1', zip: '2502', city: 'Biel/Bienne' },
			},
			debtor: null,
			amount: 21310,
			reference: null,
			message: 'Rechnung 2026-0001',
		}).split('\n');
		assert.equal(payload[0], 'SPC');
		assert.equal(payload[3], 'CH9300762011623852957');
		// Structured address: street and building number in their own lines.
		assert.deepEqual(payload.slice(4, 11), ['S', 'Stille Physio', 'Zentralplatz', '1', '2502', 'Biel/Bienne', 'CH']);
		assert.ok(payload.includes('213.10'));
		assert.equal(payload.at(-2), 'Rechnung 2026-0001');
		assert.equal(payload.at(-1), 'EPD');
		assert.equal(payload.at(-4), 'NON');
	});

	it('prints postal supplements for correspondence and encodes only the seven structured QR fields', () => {
		const address = {
			street: 'High Street',
			houseNumber: '10',
			zip: 'SW1A 2AA',
			city: 'London',
			country: 'GB',
			extra: 'c/o Post Room',
		};
		assert.equal(formatAddress(address), 'c/o Post Room, High Street 10, SW1A 2AA London, GB');
		const lines = qrBillPayload({
			iban: 'CH93 0076 2011 6238 5295 7',
			creditor: { name: 'Practice', address: { street: 'Weg', houseNumber: '1', zip: '3000', city: 'Bern' } },
			debtor: { name: 'Patient', address },
			amount: 100,
			reference: null,
			message: '',
		}).split('\n');
		assert.deepEqual(lines.slice(20, 27), ['S', 'Patient', 'High Street', '10', 'SW1A 2AA', 'London', 'GB']);
		assert.ok(!lines.includes(address.extra));
	});

	it('computes QR references and creditor references like the published examples', () => {
		// SIX implementation guide: 21 00000 00003 13947 14300 09017.
		assert.equal(modulo10('21000000000313947143000901'), 7);
		assert.equal(isValidReference('210000000003139471430009017'), true);
		assert.equal(isValidReference('210000000003139471430009018'), false);
		// ISO 11649 example.
		assert.equal(creditorReference('539007547034'), 'RF18539007547034');
		assert.equal(isValidReference('RF18 5390 0754 7034'), true);
		assert.equal(isValidReference('RF19539007547034'), false);
		const qr = qrReference('2026-0042');
		assert.equal(qr.length, 27);
		assert.equal(isValidReference(qr), true);
		assert.equal(formatReference({ type: 'QRR', value: qr }), '00 00000 00000 00000 02026 0042' + qr.at(-1));
		assert.equal(isValidReference(creditorReference('2026-0042')), true);
	});

	it('uses the QR reference with a QR-IBAN and the creditor reference with a normal IBAN', () => {
		assert.equal(isQrIban('CH44 3199 9123 0008 8901 2'), true);
		assert.equal(isQrIban('CH93 0076 2011 6238 5295 7'), false);
		const qr = paymentDetails(
			{ iban: 'CH93 0076 2011 6238 5295 7', qrIban: 'CH44 3199 9123 0008 8901 2' },
			'2026-0042',
		);
		assert.equal(qr?.iban, 'CH44 3199 9123 0008 8901 2');
		assert.equal(qr?.reference?.type, 'QRR');
		const scor = paymentDetails({ iban: 'CH93 0076 2011 6238 5295 7', qrIban: '' }, '2026-0042');
		assert.deepEqual(scor?.reference, { type: 'SCOR', value: creditorReference('2026-0042') });
		// A QR-IBAN in the IBAN field cannot be paid without a QR reference.
		assert.equal(paymentDetails({ iban: 'CH44 3199 9123 0008 8901 2', qrIban: '' }, '2026-0042'), null);
		const payload = qrBillPayload({
			iban: qr!.iban,
			creditor: { name: 'X', address: { street: 'A', houseNumber: '1', zip: '2502', city: 'Biel' } },
			debtor: null,
			amount: 100,
			reference: qr!.reference,
			message: '',
		}).split('\n');
		assert.equal(payload[3], 'CH4431999123000889012');
		assert.deepEqual(payload.slice(-4, -2), ['QRR', qr!.reference!.value]);
	});

	it('sanitizes fields, rejects invalid IID/amount<=0, derives LI country and bounds creditor reference', () => {
		assert.equal(isValidSwissIban('CH93ABCDE011623852957'), false);
		assert.throws(() => creditorReference('---'));
		const longRef = creditorReference('ABCDE12345678901234567890');
		assert.equal(longRef.length, 25);
		assert.equal(isValidReference(longRef), true);
		// LI1208805... -> test valid checksum: compute LI checksum or verify country derivation cleanly
		const payload = qrBillPayload({
			iban: 'LI21 0881 0000 2324 013A A',
			creditor: {
				name: 'Praxis\nLiechtenstein '.padEnd(90, 'X'),
				address: { street: 'Städtle\r\n1', houseNumber: '1', zip: '9490', city: 'Vaduz' },
			},
			debtor: {
				name: 'Kundin\nTest',
				address: { street: 'Weg\n2', houseNumber: '2', zip: '9494', city: 'Schaan' },
			},
			amount: 0,
			reference: null,
			message: 'Hinweis\nmit\r\nUmbruch',
		}).split('\n');
		assert.equal(payload[5].length, 70);
		assert.equal(payload[10], 'LI');
		assert.equal(payload[18], '');
		assert.equal(payload[26], 'LI');
		assert.equal(payload[29], 'Hinweis mit Umbruch');
	});
});

describe('iso weeks', () => {
	it('numbers weeks from the one with the first Thursday', () => {
		assert.equal(isoWeek('2026-11-25'), 48);
		assert.equal(isoWeek('2026-01-01'), 1);
		assert.equal(isoWeek('2027-01-01'), 53);
		assert.equal(isoWeek('2024-12-30'), 1);
	});
});

describe('addresses', () => {
	it('splits a house number off the street', () => {
		assert.deepEqual(splitStreet('Bahnhofstrasse 57'), { street: 'Bahnhofstrasse', houseNumber: '57' });
		assert.deepEqual(splitStreet('Rue du 1er Mars 12 b'), { street: 'Rue du 1er Mars', houseNumber: '12b' });
		assert.deepEqual(splitStreet('Weg 3-5'), { street: 'Weg', houseNumber: '3-5' });
		assert.deepEqual(splitStreet('Postfach'), { street: 'Postfach', houseNumber: '' });
	});

	it('formats addresses, also older ones without a house number', () => {
		const address = { street: 'Kramgasse', houseNumber: '41', zip: '3011', city: 'Bern' };
		assert.equal(formatAddress(address), 'Kramgasse 41, 3011 Bern');
		assert.equal(
			streetLine({ ...address, street: 'Kramgasse 41', houseNumber: undefined as unknown as string }),
			'Kramgasse 41',
		);
		assert.equal(formatAddress({ ...address, street: '', houseNumber: '' }), '3011 Bern');
	});
});

describe('scheduling', () => {
	const anna = 'anna' as UserId;
	const beat = 'beat' as UserId;

	it('finds conflicts for the same person only', () => {
		const existing = appointment({ assigneeId: anna });
		const candidate = appointment({
			assigneeId: anna,
			start: atTime('2026-11-23', '08:15'),
			end: atTime('2026-11-23', '08:45'),
		});
		assert.equal(conflictsFor(candidate, [existing]).length, 1);
		assert.equal(conflictsFor({ ...candidate, assigneeId: beat }, [existing]).length, 0);
		assert.equal(conflictsFor(candidate, [{ ...existing, status: 'cancelled' }]).length, 0);
	});

	it('checks arrival windows', () => {
		assert.equal(withinArrivalWindow(atTime('2026-11-23', '08:10'), { from: '08:00', to: '08:30' }), true);
		assert.equal(withinArrivalWindow(atTime('2026-11-23', '09:00'), { from: '08:00', to: '08:30' }), false);
		assert.equal(withinArrivalWindow(atTime('2026-11-23', '09:00'), null), true);
	});

	it('creates series slots on the chosen weekdays', () => {
		const slots = seriesSlots({
			firstDate: '2026-11-23',
			time: '08:00',
			durationMinutes: 30,
			weekdays: [1, 4],
			count: 4,
		});
		assert.deepEqual(
			slots.map((slot) => new Date(slot.start).getDay()),
			[1, 4, 1, 4],
		);
		assert.equal(isoWeekday(addDays('2026-11-23', 3)), 4);
	});

	it('formats grid times with zero padding and keeps the end of the day distinct', () => {
		assert.equal(minutesToTime(8 * 60 + 5), '08:05');
		assert.equal(minutesToTime(24 * 60), '24:00');
		for (let minute = 0; minute <= 24 * 60; minute++) {
			assert.equal(timeToMinutes(minutesToTime(minute)), minute);
		}
	});

	it('assigns open visits inside their window and balances load', () => {
		const open = [
			appointment({ arrivalWindow: { from: '08:00', to: '08:30' } }),
			appointment({ arrivalWindow: { from: '08:00', to: '08:30' } }),
		];
		const plan = planAssignments(open, [], [anna, beat], '2026-11-23');
		assert.equal(plan.length, 2);
		assert.notEqual(plan[0].assigneeId, plan[1].assigneeId);
	});

	it('keeps the planned time when it is free and fits the window, otherwise the closest free time', () => {
		const visit = appointment({
			start: atTime('2026-11-23', '09:10'),
			end: atTime('2026-11-23', '09:40'),
			arrivalWindow: { from: '08:30', to: '09:30' },
		});
		assert.equal(firstFreeStart(visit, '2026-11-23', anna, []), atTime('2026-11-23', '09:10'));
		const busy = appointment({
			assigneeId: anna,
			start: atTime('2026-11-23', '09:00'),
			end: atTime('2026-11-23', '09:45'),
		});
		// 09:45 is past the window; the nearest free start before the busy slot is 08:30.
		assert.equal(firstFreeStart(visit, '2026-11-23', anna, [busy]), atTime('2026-11-23', '08:30'));
	});

	it('keeps visits without a window at their planned time', () => {
		const visit = appointment({ start: atTime('2026-11-23', '10:00'), end: atTime('2026-11-23', '10:30') });
		assert.equal(firstFreeStart(visit, '2026-11-23', anna, []), atTime('2026-11-23', '10:00'));
		const busy = appointment({
			assigneeId: anna,
			start: atTime('2026-11-23', '10:15'),
			end: atTime('2026-11-23', '10:45'),
		});
		assert.equal(firstFreeStart(visit, '2026-11-23', anna, [busy]), null);
	});

	it('looks for room for a duration-only visit within the available staff windows', () => {
		const date = '2026-11-23';
		const visit = appointment({ durationOnly: true, start: atTime(date, '12:00'), end: atTime(date, '14:00') });
		const free = [{ start: Date.parse(atTime(date, '15:15')), end: Date.parse(atTime(date, '17:15')) }];
		const plan = planAssignments([visit], [], [anna, beat], date, [{ userId: beat, free }]);
		assert.equal(plan[0].assigneeId, beat);
		assert.equal(plan[0].start, atTime(date, '15:15'));
		assert.equal(planAssignments([visit], [], [anna], date, []).length, 0);
	});

	it('plans the visits with the least room first', () => {
		// Same person, both want 08:00: the fixed one gets it, the one with a window moves within it.
		const flexible = appointment({ title: 'flexibel', arrivalWindow: { from: '08:00', to: '09:00' } });
		const fixed = appointment({ title: 'fix', start: atTime('2026-11-23', '08:00') });
		const plan = planAssignments([flexible, fixed], [], [anna], '2026-11-23');
		assert.deepEqual(
			plan.map((entry) => [entry.visit.title, entry.start]),
			[
				['fix', atTime('2026-11-23', '08:00')],
				['flexibel', atTime('2026-11-23', '08:30')],
			],
		);
	});

	it('leaves a visit open when nobody is free in the window', () => {
		const busy = appointment({
			assigneeId: anna,
			start: atTime('2026-11-23', '07:30'),
			end: atTime('2026-11-23', '09:30'),
		});
		const plan = planAssignments(
			[appointment({ arrivalWindow: { from: '08:00', to: '08:30' } })],
			[busy],
			[anna],
			'2026-11-23',
		);
		assert.equal(plan.length, 0);
	});

	it('clips an overnight block at midnight while reserving its lane through the end of the day', () => {
		const night = appointment({ start: atTime('2026-11-23', '22:30'), end: atTime('2026-11-24', '00:45') });
		const late = appointment({ start: atTime('2026-11-23', '23:00'), end: atTime('2026-11-23', '23:30') });
		const result = layoutDay([night, late], 0, 1440);
		assert.deepEqual(
			result.map((row) => [row.top, row.height, row.lanes]),
			[
				[1350, 90, 2],
				[1380, 30, 2],
			],
		);
	});

	it('lays overlapping appointments side by side', () => {
		const items = layoutDay(
			[
				appointment({}),
				appointment({ start: atTime('2026-11-23', '08:15'), end: atTime('2026-11-23', '09:00') }),
				appointment({ start: atTime('2026-11-23', '10:00'), end: atTime('2026-11-23', '10:30') }),
			],
			7 * 60,
			20 * 60,
		);
		assert.deepEqual(
			items.map((item) => [item.lane, item.lanes]),
			[
				[0, 2],
				[1, 2],
				[0, 1],
			],
		);
	});
});

describe('dates, plans and permissions', () => {
	it('starts weeks on Monday and shows six weeks per month', () => {
		assert.equal(startOfWeek('2026-11-22'), '2026-11-16');
		assert.equal(monthGrid('2026-11-10').length, 42);
		assert.equal(monthGrid('2026-11-10')[0], '2026-10-26');
	});

	it('prices plans per seat with two free months per year', () => {
		const team = planFor('team');
		assert.equal(priceFor(team, 3, 'monthly'), 11700);
		assert.equal(priceFor(team, 3, 'yearly'), 117000);
	});

	it('grants administrators everything and others only their permissions', () => {
		assert.equal(roleGrants({ kind: 'administrator', permissions: [] }, 'billing.manage'), true);
		assert.equal(roleGrants({ kind: 'custom', permissions: ['finance.read'] }, 'finance.write'), false);
		assert.equal(roleGrants(null, 'contacts.read'), false);
	});

	it('books modules only when the plan includes and the tenant enables them', () => {
		assert.equal(moduleBooked({ plan: 'starter', enabledModules: ['finance'] }, 'finance'), false);
		assert.equal(moduleBooked({ plan: 'team', enabledModules: ['finance'] }, 'finance'), true);
		assert.equal(moduleBooked({ plan: 'starter', enabledModules: [] }, 'contacts'), true);
	});
});

describe('sending invoices', () => {
	const tenant = { industry: 'services' as const, enabledModules: [] };
	it('sends a secure link when the workspace handles health data', () => {
		assert.equal(defaultDelivery({ delivery: 'auto' }, tenant), 'attachment');
		assert.equal(defaultDelivery({ delivery: 'auto' }, { ...tenant, industry: 'spitex' }), 'link');
		assert.equal(defaultDelivery({ delivery: 'auto' }, { ...tenant, enabledModules: ['physio'] }), 'link');
		assert.equal(defaultDelivery({ delivery: 'attachment' }, { ...tenant, industry: 'physio' }), 'attachment');
	});

	it('compares postcodes as people type them', () => {
		assert.ok(samePostcode(' 3000 ', '3000'));
		assert.ok(samePostcode('CH-3000', '3000'));
		assert.ok(samePostcode('sw1a 1aa', 'SW1A 1AA'));
		assert.ok(!samePostcode('3001', '3000'));
		assert.ok(!samePostcode('', ''));
	});
});

describe('reminders', () => {
	const invoice = {
		kind: 'invoice' as const,
		status: 'open' as const,
		dueDate: '2026-11-30',
		reminderLevel: 0,
		reminders: [],
		lines: [{ description: 'Behandlung', quantity: 1, unitPrice: 10000, vatRate: 0 as const }],
		payments: [],
	};
	const settings = {
		reminders: [
			{ days: 10, fee: 0, text: '' },
			{ days: 10, fee: 2000, text: '' },
		],
	};

	it('uses the same level and deadline for the notice and the archived entry', () => {
		const terms = { ...settings, defaultInterest: true };
		assert.equal(prepareReminder(invoice, terms, '2026-11-30').status, 'not_due');
		assert.equal(prepareReminder({ ...invoice, status: 'draft' }, terms, '2026-12-01').status, 'none');
		const entry = { level: 1, date: '2026-12-01', dueDate: '2026-12-11', fee: 0 };
		assert.deepEqual(prepareReminder(invoice, terms, '2026-12-01'), {
			status: 'due',
			entry,
			notice: { ...entry, text: '', interest: true, interestRate: statutoryInterestRate },
		});
		const custom = prepareReminder(invoice, { ...terms, interestRate: 0 }, '2026-12-01');
		assert.equal(custom.status === 'due' && custom.notice.interestRate, 0);
	});
	it('reserves insurer mail for the intermediary', () => {
		const details = {
			law: 'KVG',
			reason: 'disease',
			sex: null,
			diagnosis: '',
			referrerGln: '',
			prescriptionId: null,
		} as const;
		assert.equal(needsInvoiceIntermediary({}), false);
		assert.equal(needsInvoiceIntermediary({ physioCase: { ...details, billingMode: 'tiers_garant' } }), false);
		assert.equal(needsInvoiceIntermediary({ physioCase: { ...details, billingMode: 'tiers_payant' } }), true);
	});

	it('is due the day after the due date, then after each reminder’s own deadline', () => {
		assert.equal(nextReminder({ ...invoice, kind: 'credit_note' }, settings, '2026-12-01'), null);
		assert.equal(nextReminder(invoice, settings, '2026-11-30')?.due, false);
		const first = nextReminder(invoice, settings, '2026-12-01')!;
		assert.deepEqual([first.level, first.due, first.dueDate], [1, true, '2026-12-11']);
		const reminded = {
			...invoice,
			reminderLevel: 1,
			reminders: [{ level: 1, date: '2026-12-01', dueDate: '2026-12-11', fee: 0, documentId: null }],
		};
		assert.equal(nextReminder(reminded, settings, '2026-12-11')?.due, false);
		assert.deepEqual(nextReminder(reminded, settings, '2026-12-12')?.step.fee, 2000);
	});

	it('stops after the last level and once the invoice is paid, fees included', () => {
		const fee = { level: 1, date: '2026-12-01', dueDate: '2026-12-11', fee: 2000, documentId: null };
		const twice = { ...invoice, reminderLevel: 2, reminders: [fee, { ...fee, level: 2 }] };
		assert.equal(nextReminder(twice, settings, '2027-01-31'), null);
		assert.equal(invoiceTotals(twice).balance, 14000);
		const paid = { ...invoice, reminders: [fee], payments: [{ date: '2026-12-05', amount: 12000 }] };
		assert.equal(invoiceTotals(paid).balance, 0);
		assert.equal(nextReminder(paid, defaultInvoiceSettings, '2027-01-31'), null);
		assert.equal(nextReminder({ ...invoice, status: 'draft' }, settings, '2027-01-31'), null);
	});
});

function invoiceFixture(overrides: Partial<Invoice>): Invoice {
	return {
		id: newId<InvoiceId>(),
		tenantId: 't' as Invoice['tenantId'],
		revision: 1,
		createdAt: '',
		updatedAt: '',
		number: '',
		kind: 'invoice',
		partyId: 'c' as Invoice['partyId'],
		issueDate: '2026-11-01',
		dueDate: '2026-12-01',
		status: 'open',
		lines: [],
		payments: [],
		reminderLevel: 0,
		reminders: [],
		notes: '',
		appointmentIds: [],
		serviceFrom: null,
		serviceTo: null,
		documentId: null,
		pdfSha256: null,
		...overrides,
	};
}

describe('bank files', () => {
	const camt = readFileSync(new URL('./fixtures/camt054.xml', import.meta.url), 'utf8');

	it('reads booked credits of a camt.054, one per transaction of a batch', () => {
		const file = parseCamt(camt);
		assert.equal(file.kind, 'camt.054');
		assert.deepEqual(
			file.credits.map((credit) => [credit.bankRef, credit.amount, credit.reference, credit.debtor]),
			[
				['ZV20261205/000001/1', 12970, '000000000000000000202600427', 'Lea Muster'],
				['ZV20261205/000001/2', 28045, '', 'Bruno Häfliger & Co'],
				['ZV20261205/000002/1', 5000, 'RF6120260043', 'Anna Beispiel'],
			],
		);
		assert.equal(file.credits[1].info, 'Rechnung vom November');
		assert.equal(file.credits[0].date, '2026-12-05');
		assert.equal(file.credits[0].currency, 'CHF');
	});

	it('reads a camt.053 statement and refuses other files and entity tricks', () => {
		const statement = camt
			.replace('camt.054.001.08', 'camt.053.001.08')
			.replaceAll('BkToCstmrDbtCdtNtfctn', 'BkToCstmrStmt')
			.replaceAll('Ntfctn>', 'Stmt>');
		assert.equal(parseCamt(statement).kind, 'camt.053');
		assert.equal(parseCamt(statement).credits.length, 3);
		assert.throws(() => parseCamt('<Document><pain/></Document>'), CamtError);
		assert.throws(() => parseCamt('no xml'), CamtError);
		assert.throws(
			() => parseCamt('<!DOCTYPE d [<!ENTITY a "aaaa">]><Document>&a;</Document>'),
			(error: unknown) => error instanceof CamtError && error.reason === 'not_xml',
		);
	});

	it('accepts a real leap day and the upper bank amount limit, and rejects unbookable credits', () => {
		const dated = camt.replaceAll('2026-12-05', '2028-02-29');
		const credit = parseCamt(dated.replace('129.70', '21474836.47')).credits[0];
		assert.equal(credit.date, '2028-02-29');
		assert.equal(credit.amount, 2147483647);
		for (const amount of ['0.00', '21474836.48'])
			assert.throws(() => parseCamt(camt.replace('129.70', amount)), CamtError);
		assert.throws(() => parseCamt(dated.replaceAll('2028-02-29', '2026-02-29')), CamtError);
	});

	it('matches credits by QR or Creditor Reference and suggests invoices by amount and name', () => {
		const make = (id: string, number: string, unitPrice: number, partyId: string) => ({
			...invoiceFixture({
				id: id as Invoice['id'],
				number,
				status: 'open',
				lines: [{ description: 'x', quantity: 1, unitPrice, vatRate: 0 }],
			}),
			partyId: partyId as Invoice['partyId'],
		});
		const invoices = [
			make('a', '2026-0042', 12970, 'lea'),
			make('b', '2026-0043', 9000, 'anna'),
			make('c', '2026-0044', 28045, 'bruno'),
			make('d', '2026-0045', 5000, 'other'),
		];
		const [qr, , scor] = parseCamt(camt).credits;
		assert.equal(matchCredit(qr, invoices)?.id, 'a');
		assert.equal(matchCredit(scor, invoices)?.id, 'b');
		const sameReference = make('e', '20260042', 1000, 'anna');
		assert.equal(matchCredit(qr, [...invoices, sameReference]), null);
		assert.equal(matchCredit(qr, [...invoices, { ...sameReference, status: 'cancelled' as const }])?.id, 'a');
		assert.equal(matchCredit({ reference: '' }, invoices), null);
		const names: Record<string, string> = { bruno: 'Bruno Häfliger', anna: 'Anna Beispiel', other: 'X', lea: 'Lea' };
		let nameReads = 0;
		const suggestions = paymentSuggestions(invoices, (invoice) => {
			nameReads++;
			return names[invoice.partyId];
		});
		assert.deepEqual(suggestions({ amount: 28045, debtor: 'Bruno' }), [
			{ invoiceId: 'c', number: '2026-0044', recipient: 'Bruno Häfliger', balance: 28045 },
		]);
		assert.deepEqual(
			suggestions({ amount: 5000, debtor: 'Anna Beispiel' }).map((row) => row.invoiceId),
			['d', 'b'],
		);
		assert.equal(nameReads, invoices.length);
		const suggested = suggestInvoices(
			{ amount: 28045, debtor: 'Bruno Häfliger & Co' },
			invoices,
			(invoice) => names[invoice.partyId],
		);
		assert.deepEqual(
			suggested.map((invoice) => invoice.id),
			['c'],
		);
		assert.deepEqual(
			suggestInvoices({ amount: 5000, debtor: 'Anna Beispiel' }, invoices, (invoice) => names[invoice.partyId]).map(
				(invoice) => invoice.id,
			),
			['d', 'b'],
		);
		assert.equal(matchCredit({ reference: qr.reference, currency: 'EUR' }, invoices), null);
		assert.deepEqual(
			suggestInvoices(
				{ amount: 28045, debtor: 'Bruno Häfliger & Co', currency: 'EUR' },
				invoices,
				(invoice) => names[invoice.partyId],
			),
			[],
		);
	});

	it('rejects malformed XML entities/amounts, filters batch TxDtls debits and requires item amounts', () => {
		assert.throws(
			() =>
				parseCamt(
					'<Document><BkToCstmrStmt><Stmt><Ntry><CdtDbtInd>CRDT</CdtDbtInd><BookgDt><Dt>2026-12-01</Dt></BookgDt><AcctSvcrRef>R1</AcctSvcrRef><Amt Ccy="CHF">&#x110000;</Amt></Ntry></Stmt></BkToCstmrStmt></Document>',
				),
			CamtError,
		);
		assert.throws(
			() =>
				parseCamt(
					'<Document><BkToCstmrStmt><Stmt><Ntry><CdtDbtInd>CRDT</CdtDbtInd><BookgDt><Dt>2026-12-01</Dt></BookgDt><AcctSvcrRef>R1</AcctSvcrRef><Amt Ccy="CHF">-10.00</Amt></Ntry></Stmt></BkToCstmrStmt></Document>',
				),
			CamtError,
		);
		assert.throws(
			() =>
				parseCamt(
					'<Document><BkToCstmrDbtCdtNtfctn><Ntfctn><Ntry><CdtDbtInd>CRDT</CdtDbtInd><BookgDt><Dt>2026-12-01</Dt></BookgDt><AcctSvcrRef>B1</AcctSvcrRef><Amt Ccy="CHF">20.00</Amt><NtryDtls><TxDtls><Amt Ccy="CHF">10.00</Amt></TxDtls><TxDtls></TxDtls></NtryDtls></Ntry></Ntfctn></BkToCstmrDbtCdtNtfctn></Document>',
				),
			CamtError,
		);
		const batch = parseCamt(
			'<Document><BkToCstmrDbtCdtNtfctn><Ntfctn><Ntry><CdtDbtInd>CRDT</CdtDbtInd><BookgDt><Dt>2026-12-01</Dt></BookgDt><AcctSvcrRef>B1</AcctSvcrRef><Amt Ccy="CHF">15.00</Amt><NtryDtls><TxDtls><CdtDbtInd>CRDT</CdtDbtInd><Amt Ccy="CHF">25.00</Amt></TxDtls><TxDtls><CdtDbtInd>DBIT</CdtDbtInd><Amt Ccy="CHF">10.00</Amt></TxDtls></NtryDtls></Ntry></Ntfctn></BkToCstmrDbtCdtNtfctn></Document>',
		);
		assert.equal(batch.credits.length, 1);
		assert.equal(batch.credits[0].amount, 2500);
	});
});

describe('sender domains', () => {
	const records = expectedRecords(
		'praxis.ch',
		{ selector: 'clinks-a1b2c3', publicKey: 'MIIBkey+/=' },
		'_spf.clinks.ch',
	);

	it('normalizes domains and keeps newsletter mail on its own domain', () => {
		assert.equal(normalizeDomain(' @Praxis.CH. '), 'praxis.ch');
		assert.equal(normalizeDomain('news.praxis.ch'), 'news.praxis.ch');
		assert.equal(normalizeDomain('praxis'), null);
		assert.equal(normalizeDomain('a b.ch'), null);
		assert.ok(senderFits('personal', 'business'));
		assert.ok(!senderFits('newsletter', 'business'));
		assert.ok(!senderFits('business', 'newsletter'));
	});

	it('lists the records to publish', () => {
		assert.deepEqual(
			records.map((record) => [record.host, record.value]),
			[
				['praxis.ch', 'v=spf1 include:_spf.clinks.ch ~all'],
				['clinks-a1b2c3._domainkey.praxis.ch', 'v=DKIM1; k=rsa; p=MIIBkey+/='],
				['_dmarc.praxis.ch', 'v=DMARC1; p=none'],
			],
		);
	});

	it('judges DNS answers: an existing SPF needs only the include, DKIM must be our key', () => {
		const dns: Record<string, string[]> = {
			'praxis.ch': [
				'google-site-verification=x',
				'v=spf1 include:spf.protection.outlook.com include:_spf.clinks.ch -all',
			],
			'clinks-a1b2c3._domainkey.praxis.ch': ['v=DKIM1; k=rsa; p=MIIB key+/='],
			'_dmarc.praxis.ch': ['v=DMARC1; p=quarantine; rua=mailto:d@praxis.ch'],
		};
		const ok = checkRecords(records, (host) => dns[host] ?? [], '_spf.clinks.ch');
		assert.ok(domainVerified(ok));
		assert.equal(domainVerified(ok.slice(0, 1)), false);
		const wrong = checkRecords(
			records,
			(host) =>
				({ 'praxis.ch': ['v=spf1 -all'], 'clinks-a1b2c3._domainkey.praxis.ch': ['v=DKIM1; p=OTHER'] })[host] ?? [],
			'_spf.clinks.ch',
		);
		assert.deepEqual(
			wrong.map((check) => [check.record, check.ok, check.found]),
			[
				['spf', false, 'v=spf1 -all'],
				['dkim', false, 'v=DKIM1; p=OTHER'],
				['dmarc', false, null],
			],
		);
		assert.ok(!domainVerified(wrong));
	});
});
