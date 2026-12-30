import { expect, it } from 'vitest';
import { bookingAssignees, publishedCatalog } from '../src/booking/catalog.ts';

const staff = [
	{ userId: 'a', displayName: 'Ada' },
	{ userId: 'b', displayName: 'Barbara' },
];
const offer = { id: 'therapy', archived: false, onlineBookable: true, assigneeIds: ['c', 'a'] };

it('keeps a restricted type restricted after a member leaves the online team', () => {
	const publicType = { ...offer, assigneeIds: ['a'] };
	expect(publishedCatalog([offer], staff)).toEqual({ bookingTypes: [publicType], therapists: [staff[0]] });
	expect(offer.assigneeIds).toEqual(['c', 'a']);
	expect(publishedCatalog([offer], [staff[1]])).toEqual({ bookingTypes: [], therapists: [] });
});

it('ignores internal and archived offers even when they used to allow everyone', () => {
	const open = { ...offer, assigneeIds: [] };
	expect(
		publishedCatalog(
			[
				{ ...open, archived: true },
				{ ...open, onlineBookable: false },
			],
			staff,
		),
	).toEqual({ bookingTypes: [], therapists: [] });
	expect(publishedCatalog([open], staff)).toEqual({ bookingTypes: [open], therapists: staff });
});

it('intersects explicit assignments with active staff, preserving team order', () => {
	expect(bookingAssignees(staff, [])).toEqual(['a', 'b']);
	expect(bookingAssignees(staff, ['b', 'a', 'b', 'c'])).toEqual(['a', 'b']);
	expect(bookingAssignees(staff, ['c'])).toEqual([]);
});
