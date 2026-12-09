import { describe, expect, it } from 'vitest';
import type { ModuleKey, Permission } from '@clinks/domain/types';
import { calendarAccess, calendarQuery, readCalendarState } from '../src/lib/features/calendar/calendar-views.ts';

const session = (permissions: Permission[], modules: ModuleKey[]) => ({
	can: (permission: Permission) => permissions.includes(permission),
	hasModule: (module: ModuleKey) => modules.includes(module),
});
const read = (address: string, remembered: { display?: string; unit?: string } | null = null, phone = false) =>
	readCalendarState(new URLSearchParams(address), { displays: ['calendar', 'team'], remembered, phone });

describe('calendar views', () => {
	it('offers the views and the kinds of the modules a workspace has', () => {
		expect(calendarAccess(session(['calendar.read'], ['calendar', 'physio']))).toEqual({
			displays: ['calendar', 'team'],
			kinds: ['meeting', 'physio', 'other'],
		});
		expect(calendarAccess(session([], ['calendar', 'spitex'])).displays).toEqual([]);
	});

	it('reads the view from the address, then from the last use, then the default for the screen', () => {
		expect(read('view=team')).toMatchObject({ display: 'team', unit: 'day' });
		expect(read('view=calendar&unit=month')).toMatchObject({ display: 'calendar', unit: 'month' });
		expect(read('', { display: 'calendar', unit: 'month' })).toMatchObject({ display: 'calendar', unit: 'month' });
		expect(read('')).toMatchObject({ display: 'calendar', unit: 'week' });
		expect(read('', null, true)).toMatchObject({ display: 'calendar', unit: 'day' });
		// An address that asks for a view ignores the last use; a unit the view lacks falls back to its own.
		expect(read('view=calendar', { display: 'team', unit: 'month' })).toMatchObject({ unit: 'week' });
		expect(read('view=team&unit=month')).toMatchObject({ display: 'team', unit: 'day' });
		expect(read('view=board')).toMatchObject({ display: 'calendar' });
	});

	it('keeps older addresses working', () => {
		expect(read('view=week')).toMatchObject({ display: 'calendar', unit: 'week' });
		expect(read('view=day')).toMatchObject({ display: 'calendar', unit: 'day' });
		expect(read('view=resources')).toMatchObject({ display: 'team', unit: 'day' });
	});

	it('writes only what differs from showing everything', () => {
		const state = read('view=calendar&unit=day&mine=1&hide=physio,nonsense');
		expect(state).toMatchObject({ mine: true, hiddenKinds: ['physio'] });
		expect(calendarQuery(state)).toEqual({ view: 'calendar', unit: 'day', mine: '1', hide: 'physio' });
		expect(calendarQuery(read('view=team'))).toEqual({ view: 'team', unit: 'day', mine: null, hide: null });
	});
});
