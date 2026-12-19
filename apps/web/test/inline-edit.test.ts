import assert from 'node:assert/strict';
import { describe, it } from 'vitest';

import { InlineEditor, maskValue } from '@clinks/ui/kit/inline-edit';
import { addressField, readAddress } from '../src/lib/features/contacts/contact-fields.ts';
import { inlineKinds } from '../src/lib/components/kit/inline-kinds.ts';
import { badgeCounts } from '../src/lib/features/shell/nav-badges.svelte.ts';
import { visitWeekdays } from '../src/lib/features/spitex/clients.svelte.ts';
import { ageOn } from '@clinks/domain/dates';

describe('inline editor', () => {
	it('saves a changed value and leaves edit mode', async () => {
		const saved: string[] = [];
		const editor = new InlineEditor((value) => {
			saved.push(value);
			return true;
		});
		editor.start('Bern');
		editor.draft = '  Biel ';
		assert.equal(await editor.commit(), true);
		assert.deepEqual(saved, ['Biel']);
		assert.equal(editor.editing, false);
	});

	it('saves the normalised value and treats an unchanged normalised value as unchanged', async () => {
		const saved: string[] = [];
		const phone = inlineKinds.phone.normalize;
		const editor = new InlineEditor((value) => saved.push(value), undefined, phone);
		editor.start('+41 79 123 45 67');
		editor.draft = '079 123 45 67';
		assert.equal(await editor.commit(), true);
		assert.deepEqual(saved, []);
		editor.start('');
		editor.draft = '0041 31 123 45 67';
		await editor.commit();
		assert.deepEqual(saved, ['+41 31 123 45 67']);
	});

	it('does not save a grouped IBAN on blur unless the value changes', async () => {
		const saved: string[] = [];
		const editor = new InlineEditor((value) => saved.push(value), undefined, inlineKinds.iban.normalize);
		const grouped = 'CH44 3199 9123 0008 8901 2';
		for (const value of [grouped, 'CH4431999123000889012']) {
			editor.start(grouped);
			editor.draft = value;
			assert.equal(await editor.commit(), true);
			assert.equal(editor.editing, false);
			assert.equal(editor.dirty, false);
		}
		assert.deepEqual(saved, []);
		editor.start(grouped);
		editor.draft = 'CH93 0076 2011 6238 5295 7';
		assert.equal(await editor.commit(), true);
		assert.deepEqual(saved, ['CH9300762011623852957']);
	});

	it('normalises and checks the formatted kinds like their form inputs', () => {
		assert.equal(inlineKinds.ahv.normalize('7561234567897'), '756.1234.5678.97');
		assert.equal(inlineKinds.ahv.problem('756.1234.5678.97'), null);
		assert.equal(inlineKinds.ahv.problem('756.1234.5678.90'), 'ui.ws.field.ahv_invalid');
		assert.equal(inlineKinds.phone.problem('12'), 'ui.ws.field.phone_invalid');
		assert.equal(inlineKinds.money.normalize("1'234,5"), '1’234.50');
		assert.equal(inlineKinds.money.normalize('zehn'), 'zehn');
		assert.equal(inlineKinds.money.problem('zehn'), 'ui.ws.field.money_invalid');
		assert.equal(inlineKinds.percent.normalize('7,70 %'), '7.7');
		assert.equal(inlineKinds.iban.normalize('ch93 0076 2011 6238 5295 7'), 'CH9300762011623852957');
		assert.equal(inlineKinds.iban.display('CH9300762011623852957'), 'CH93 0076 2011 6238 5295 7');
		assert.equal(inlineKinds.zsr.normalize('c 123.456'), 'C123456');
	});

	it('does not save an unchanged value', async () => {
		let calls = 0;
		const editor = new InlineEditor(() => calls++);
		editor.start('Bern');
		assert.equal(await editor.commit(), true);
		assert.equal(calls, 0);
	});

	it('stays in edit mode when validation or the save fails', async () => {
		const invalid = new InlineEditor(
			() => true,
			(value) => (value ? null : 'required'),
		);
		invalid.start('x');
		invalid.draft = '';
		assert.equal(await invalid.commit(), false);
		assert.equal(invalid.error, 'required');
		assert.equal(invalid.editing, true);

		const failing = new InlineEditor(() => null);
		failing.start('a');
		failing.draft = 'b';
		assert.equal(await failing.commit(), false);
		assert.equal(failing.editing, true);
	});

	it('does not discard a later draft or write twice while saving', async () => {
		const write = Promise.withResolvers<boolean>();
		const writes: string[] = [];
		const editor = new InlineEditor((value) => {
			writes.push(value);
			return write.promise;
		});
		editor.start('A');
		editor.draft = 'B';
		const first = editor.commit();
		assert.equal(await editor.commit(), false);
		editor.draft = 'C';
		write.resolve(true);
		assert.equal(await first, false);
		assert.equal(editor.editing, true);
		assert.equal(editor.draft, 'C');
		assert.equal(await editor.commit(), true);
		assert.deepEqual(writes, ['B', 'C']);
	});
	it('restores the original on Escape', () => {
		const editor = new InlineEditor(() => true);
		editor.start('Bern');
		editor.draft = 'Zürich';
		editor.keydown({ key: 'Escape', preventDefault() {}, stopPropagation() {} } as KeyboardEvent);
		assert.equal(editor.editing, false);
		assert.equal(editor.draft, 'Bern');
	});

	it('masks identifiers but keeps separators and the last digits', () => {
		assert.equal(maskValue('756.1234.5678.97'), '•••.••••.••••.97');
	});
});

describe('contact fields', () => {
	it('edits the address as street, house number, postal code and city', () => {
		const text = { t: (key: string) => key, date: String };
		const field = addressField({ street: 'Kramgasse', houseNumber: '41', zip: '3011', city: 'Bern' }, text);
		assert.equal(field.display, 'Kramgasse 41, 3011 Bern');
		assert.deepEqual(
			field.parts?.map((part) => part.key),
			['street', 'houseNumber', 'zip', 'city'],
		);
		assert.equal(field.validate?.(JSON.stringify({ zip: '30' })), 'error.ws.invalid_zip');
		assert.equal(field.validate?.(field.value), null);
	});

	it('edits an international postcode in the patient record using the country of the stored address', () => {
		const field = addressField(
			{
				street: 'High Street',
				houseNumber: '5',
				zip: 'SW1A 2AA',
				city: 'London',
				country: 'GB',
				extra: 'c/o Front Desk',
			},
			{ t: (key) => key, date: String },
		);
		assert.equal(field.validate?.(field.value), null);
		assert.equal(field.parts?.find((part) => part.key === 'zip')?.inputmode, 'text');
	});

	it('reads an edited address back', () => {
		assert.deepEqual(readAddress(JSON.stringify({ street: ' Weg ', houseNumber: '2', zip: '2500', city: 'Biel' })), {
			street: 'Weg',
			houseNumber: '2',
			zip: '2500',
			city: 'Biel',
		});
		// A number left in the street moves to the house number.
		assert.equal(readAddress(JSON.stringify({ street: 'Weg 2', zip: '', city: '' })).houseNumber, '2');
	});

	it('computes ages', () => {
		assert.equal(ageOn('1968-03-14', '2026-03-13'), 57);
		assert.equal(ageOn('1968-03-14', '2026-03-14'), 58);
	});
});

describe('sidebar badges', () => {
	it('counts late tasks, unread mail, overdue invoices and unbilled patients', () => {
		const now = new Date('2026-11-21T10:00:00Z');
		const me = 'u1' as never;
		const badges = badgeCounts(
			{
				tasks: [
					{ status: 'todo', assigneeIds: [me], dueDate: '2026-11-01' },
					{ status: 'todo', assigneeIds: [me], dueDate: null },
					{ status: 'done', assigneeIds: [me], dueDate: '2026-11-01' },
				] as never,
				mails: [
					{ folder: 'inbox', read: false },
					{ folder: 'sent', read: false },
				] as never,
				invoices: [],
				appointments: [
					{ kind: 'physio', status: 'done', billedInvoiceId: null, partyId: 'c1' },
					{ kind: 'physio', status: 'done', billedInvoiceId: null, partyId: 'c1' },
					{ kind: 'spitex', assigneeId: null, start: '2026-11-22T08:00:00.000Z' },
				] as never,
			},
			me,
			now,
		);
		assert.deepEqual(badges['/mail'], { count: 1, tone: 'info' });
		assert.deepEqual(badges['/physio'], { count: 1, tone: 'attention' });
		// The open visit and the late task both wait in the calendar.
		assert.deepEqual(badges['/calendar'], { count: 2, tone: 'attention' });
		assert.equal(badges['/finance'], undefined);
	});

	it('marks the weekdays with visits, Monday first', () => {
		const days = visitWeekdays([{ start: '2026-11-16T09:00:00' }, { start: '2026-11-22T09:00:00' }] as never);
		assert.deepEqual(days, [true, false, false, false, false, false, true]);
	});
});
