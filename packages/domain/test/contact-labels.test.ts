import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import {
	checkContactLabels,
	isLabelColor,
	labelSuggestions,
	labelSuggestionsFor,
	matchesLabels,
} from '../src/contact-labels.ts';
import { contactRoles } from '../src/contact-roles.ts';
import { industries } from '../src/types.ts';
import type { LabelGroupId, LabelId } from '../src/ids.ts';

const group = (id: string, multiple: boolean, role: 'client' | null = null, archived = false) => ({
	id: id as LabelGroupId,
	multiple,
	role,
	archived,
});
const option = (id: string, groupId: string, archived = false) => ({
	id: id as LabelId,
	groupId: groupId as LabelGroupId,
	archived,
});
const groups = [group('region', false), group('klv', true, 'client'), group('old', true, null, true)];
const known = [
	option('biel', 'region'),
	option('lyss', 'region'),
	option('a', 'klv'),
	option('b', 'klv'),
	option('gone', 'region', true),
	option('x', 'old'),
];
const ids = (...values: string[]) => values as LabelId[];

describe('contact labels', () => {
	it('takes options of the catalog, one per single-choice group, several per multiple-choice group', () => {
		const check = (next: LabelId[], roles: ('client' | 'patient')[] = ['client']) =>
			checkContactLabels({ next, before: [], known, groups, roles });
		assert.equal(check(ids('biel', 'a', 'b')), null);
		assert.equal(check(ids('biel', 'lyss')), 'single');
		assert.equal(check(ids('typo')), 'unknown');
		assert.equal(check(ids('gone')), 'archived');
		assert.equal(check(ids('x')), 'archived');
	});

	it('gives a role-bound group only to contacts with the role', () => {
		assert.equal(checkContactLabels({ next: ids('a'), before: [], known, groups, roles: [] }), 'role');
	});

	it('keeps what the contact had: options the caller cannot see, archived, or after role removal', () => {
		assert.equal(
			checkContactLabels({ next: ids('hidden', 'gone'), before: ids('hidden', 'gone'), known, groups, roles: [] }),
			null,
		);
		assert.equal(checkContactLabels({ next: ids('a'), before: ids('a'), known, groups, roles: [] }), null);
		assert.equal(
			checkContactLabels({ next: ids('biel', 'lyss'), before: ids('biel', 'lyss'), known, groups, roles: [] }),
			null,
		);
	});

	it('filters with or inside a group and and across groups, never matching unknown ids', () => {
		const groupOf = (id: LabelId) => known.find((entry) => entry.id === id)?.groupId;
		assert.equal(matchesLabels(ids('biel', 'a'), ids('biel', 'lyss', 'a'), groupOf), true);
		assert.equal(matchesLabels(ids('biel'), ids('biel', 'a'), groupOf), false);
		assert.equal(matchesLabels(ids('biel'), ids('unknown'), groupOf), false);
		assert.equal(matchesLabels(ids('biel'), ids('biel', 'unknown'), groupOf), false);
		assert.equal(matchesLabels([], [], groupOf), true);
	});

	it('suggests valid groups for every industry', () => {
		for (const industry of industries)
			for (const suggestion of labelSuggestions[industry]) {
				assert.ok(suggestion.role === null || contactRoles.includes(suggestion.role));
				for (const entry of suggestion.options) assert.ok(isLabelColor(entry.color), entry.name);
			}
	});

	it('leaves out suggestions for a role whose module is not booked', () => {
		const names = (modules: ('spitex' | 'physio')[]) =>
			labelSuggestionsFor('spitex', modules).map((entry) => entry.name);
		assert.deepEqual(names([]), ['Region', 'Etiketten']);
		assert.ok(names(['spitex']).includes('KLV-Leistungsgruppen'));
	});
});
