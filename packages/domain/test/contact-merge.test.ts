import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { blankMerge, conflicting, initialMerge, mergeFields, mergePatch, mergeValue } from '../src/contact-merge.ts';
import type { LabelGroupId, LabelId } from '../src/ids.ts';
import type { Contact } from '../src/types.ts';

const contact = (overrides: Partial<Omit<Contact, 'id'>> & { id?: string }): Contact =>
	({
		id: 'c',
		tenantId: 't',
		revision: 1,
		createdAt: '',
		updatedAt: '',
		kind: 'person',
		firstName: 'Lea',
		lastName: 'Muster',
		companyName: '',
		email: '',
		phone: '',
		address: { street: '', houseNumber: '', zip: '', city: '' },
		birthDate: null,
		labels: [],
		notes: '',
		archived: false,
		...overrides,
	}) as unknown as Contact;

describe('contact merge', () => {
	const kept = contact({
		id: 'a',
		email: 'lea@example.ch',
		phone: '032 111 11 11',
		address: { street: 'Seeweg', houseNumber: '5', zip: '2502', city: 'Biel' },
		labels: ['vip', 'biel'] as LabelId[],
		notes: 'Allergie: Nüsse',
	});
	const other = contact({
		id: 'b',
		email: 'lea.muster@example.ch',
		mobile: '079 222 22 22',
		ahvNumber: '756.1234.5678.97',
		address: { street: 'Seeweg', houseNumber: '7', zip: '2502', city: 'Biel' },
		labels: ['news', 'lyss', 'vip'] as LabelId[],
		notes: 'Allergie: Nüsse',
	});

	it('starts from the kept contact and fills its empty fields from the other', () => {
		const values = initialMerge(kept, [other]);
		assert.equal(values.email, 'lea@example.ch');
		assert.equal(values.mobile, '079 222 22 22');
		assert.equal(values.ahvNumber, '756.1234.5678.97');
		assert.equal(values.houseNumber, '5');
		assert.equal(values.notes, 'Allergie: Nüsse', 'the same note only once');
	});

	it('names the fields that need a decision', () => {
		assert.equal(conflicting(kept, other, 'email'), true);
		assert.equal(conflicting(kept, other, 'houseNumber'), true);
		assert.equal(conflicting(kept, other, 'street'), false, 'equal');
		assert.equal(conflicting(kept, other, 'ahvNumber'), false, 'only one has it');
		assert.equal(mergeValue(other, 'zip'), '2502');
	});

	it('starts blank before any contact is chosen', () => {
		assert.deepEqual(Object.keys(blankMerge()), [...mergeFields]);
		assert.ok(Object.values(blankMerge()).every((value) => value === ''));
	});

	it('builds the update with the address from its parts and the labels of both', () => {
		const values = { ...initialMerge(kept, [other]), email: 'lea.muster@example.ch', birthDate: '', language: 'xx' };
		// «Region» takes one option: the kept contact's Biel wins over Lyss.
		const region = { id: 'region' as LabelGroupId, multiple: false };
		const patch = mergePatch(values, [kept, other], (id) => (id === 'biel' || id === 'lyss' ? region : undefined));
		assert.equal(patch.email, 'lea.muster@example.ch');
		assert.deepEqual(patch.address, { street: 'Seeweg', houseNumber: '5', zip: '2502', city: 'Biel' });
		assert.deepEqual(patch.labels, ['vip', 'biel', 'news']);
		assert.equal(patch.language, undefined, 'only a known language');
		assert.equal(patch.birthDate, null);
		assert.equal(patch.insuranceNumber, undefined);
	});
});
