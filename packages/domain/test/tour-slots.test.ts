import { it, expect } from 'vitest';
import { findPlacement, nearestVisit, type TourVisit, type TourDay } from '../src/tour-slots.ts';
import { newId } from '../src/ids.ts';
const timeZone = 'Europe/Zurich',
	date = '2027-01-01';
const at = (clock: string) => date + 'T' + clock + ':00+01:00';
const morning: TourVisit = {
	id: newId(),
	revision: 1,
	start: at('08:00'),
	end: at('08:30'),
	arrivalWindow: { from: '07:30', to: '08:30' },
};
const evening: TourVisit = {
	id: newId(),
	revision: 1,
	start: at('18:00'),
	end: at('19:00'),
	arrivalWindow: { from: '17:00', to: '19:00' },
};
const day = (...slots: string[][]): TourDay => ({
	date,
	timeZone,
	people: [{ userId: 'u', free: slots.map(([a, b]) => ({ start: Date.parse(at(a)), end: Date.parse(at(b)) })) }],
});
it('chooses the closest treatment independently of availability, or keeps a specific selection', () => {
	expect(nearestVisit([morning, evening], 1030, timeZone).visit.id).toBe(evening.id);
	expect(nearestVisit([morning, evening], 765, timeZone).visit.id).toBe(morning.id);
	expect(findPlacement([morning, evening], 490, 'u', day(['17:00', '20:00']))).toMatchObject({
		visitId: morning.id,
		outside: true,
	});
	expect(findPlacement([morning], 1080, 'u', day(['07:30', '20:00']))).toMatchObject({ minutes: 510, outside: false });
});
it('fits the full duration and uses the earlier of two equivalent starts', () => {
	const free = day(['07:30', '08:00'], ['08:30', '09:00']);
	expect(findPlacement([morning], 480, 'u', free)?.minutes).toBe(450);
	expect(findPlacement([morning], 495, 'u', free)?.minutes).toBe(510);
	expect(findPlacement([morning], 500, 'u', day(['08:15', '08:44']))).toBeNull();
	expect(findPlacement([{ ...morning, arrivalWindow: null }], 595, 'u', day(['09:00', '11:00']))?.minutes).toBe(595);
});
