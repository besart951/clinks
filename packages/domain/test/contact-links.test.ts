import assert from 'node:assert/strict';
import { it } from 'vitest';
import {
	contactLinkKinds,
	insurerOf,
	isCareKind,
	isContactLinkKind,
	linkRoleFor,
	linksOf,
} from '../src/contact-links.ts';
import type { ContactId, ContactLinkId } from '../src/ids.ts';
import type { ContactLink } from '../src/types.ts';

const link = (id: string, contactId: string, linkedId: string, kind: ContactLink['kind']) =>
	({
		id: id as ContactLinkId,
		contactId: contactId as ContactId,
		linkedId: linkedId as ContactId,
		kind,
		role: null,
	}) as ContactLink;
const fritz = 'fritz' as ContactId;

it('shows a contact’s links both ways, its own first', () => {
	const links = [
		link('1', 'ruth', 'fritz', 'relative'),
		link('2', 'fritz', 'dr', 'gp'),
		link('3', 'fritz', 'ruth', 'emergency'),
		link('4', 'x', 'y', 'gp'),
	];
	assert.deepEqual(
		linksOf(fritz, links).map((view) => [view.link.id, view.other, view.outgoing]),
		[
			['3', 'ruth', true],
			['2', 'dr', true],
			['1', 'ruth', false],
		],
	);
	assert.equal(insurerOf(fritz, [...links, link('5', 'fritz', 'helsana', 'insurer')]), 'helsana');
	assert.equal(insurerOf(fritz, links), null);
});

it('knows its kinds and which reach the staff on a visit', () => {
	assert.equal(isContactLinkKind('gp'), true);
	assert.equal(isContactLinkKind('Hausarzt'), false);
	assert.deepEqual(contactLinkKinds.filter(isCareKind), ['emergency', 'gp']);
});

it('binds a new link to the client or patient role the caller may set', () => {
	assert.equal(
		linkRoleFor(['payer', 'client'], () => true),
		'client',
	);
	assert.equal(
		linkRoleFor(['client'], (role) => role !== 'client'),
		null,
	);
	assert.equal(
		linkRoleFor(['patient', 'referrer'], () => true),
		'patient',
	);
	assert.equal(
		linkRoleFor([], () => true),
		null,
	);
});
