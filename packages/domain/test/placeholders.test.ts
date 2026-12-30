import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { fillPlaceholders } from '../src/mail/placeholders.ts';

describe('placeholders', () => {
	const lea = { kind: 'person', displayName: 'Lea Graf', firstName: 'Lea', lastName: 'Graf' } as const;

	it('fills them per recipient', () => {
		assert.equal(
			fillPlaceholders('Hallo {vorname} {nachname} – {firma}, {anrede}', lea, 'Stille'),
			'Hallo Lea Graf – Stille, Lea Graf',
		);
	});

	it('greets an organization by its name and leaves them empty without a recipient', () => {
		const organization = { kind: 'organization', displayName: 'Muster AG' } as const;
		assert.equal(fillPlaceholders('{nachname}', organization, 'Stille'), 'Muster AG');
		assert.equal(fillPlaceholders('Guten Tag {anrede}', organization, 'Stille'), 'Guten Tag Muster AG');
		assert.equal(fillPlaceholders('Hallo {vorname}, {firma}', null, 'Stille'), 'Hallo , Stille');
	});

	it('keeps braces that are no placeholder', () => {
		assert.equal(fillPlaceholders('{unbekannt} {VORNAME}', lea, 'Stille'), '{unbekannt} {VORNAME}');
	});
});
