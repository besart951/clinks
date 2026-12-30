import { expect, it } from 'vitest';
import { openVisit, plannedVisit } from '../src/spitex/open-visit.ts';
import { newId, type PartyId, type SeriesId } from '../src/shared/ids.ts';

it('creates an unassigned visit at local time and retains the series and arrival window', () => {
	const details = {
		partyId: newId<PartyId>(),
		title: 'Pflege',
		notes: '',
		startTime: '09:00',
		durationMinutes: 30,
		arrivalWindow: { from: '08:30', to: '09:30' },
	};
	const seriesId = newId<SeriesId>();
	const visit = openVisit(details, '2027-07-12', seriesId, 'Europe/Zurich');
	expect(visit).toMatchObject({
		partyId: details.partyId,
		seriesId,
		arrivalWindow: details.arrivalWindow,
		start: '2027-07-12T07:00:00.000Z',
		end: '2027-07-12T07:30:00.000Z',
		assigneeId: null,
		billedInvoiceId: null,
	});
	expect(openVisit({ ...details, durationOnly: true }, '2027-01-12', null, 'Europe/Zurich').start).toBe(
		'2027-01-12T11:00:00.000Z',
	);
});

it('records the generated day, treatment and duration-only time for recurring visits', () => {
	const visit = plannedVisit(
		{
			title: 'Pflege',
			notes: '',
			service: 'care',
			startTime: '08:30',
			durationOnly: true,
			durationMinutes: 25,
			arrivalWindow: null,
		},
		'2027-03-28',
		'Europe/Zurich',
	);
	expect(visit).toMatchObject({
		status: 'planned',
		durationOnly: true,
		service: 'care',
		start: '2027-03-28T10:00:00.000Z',
		end: '2027-03-28T10:25:00.000Z',
		visitOrigin: { date: '2027-03-28', revision: 1 },
	});
});
