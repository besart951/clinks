import { describe, expect, it } from 'vitest';
import type { ModuleKey, Permission } from '@clinks/domain/modules';
import {
	boardType,
	calendarAccess,
	calendarQuery,
	readCalendarState,
	unitsOf,
} from '../src/lib/features/calendar/calendar-views.ts';

const session = (permissions: Permission[], modules: ModuleKey[]) => ({
	can: (permission: Permission) => permissions.includes(permission),
	hasModule: (module: ModuleKey) => modules.includes(module),
});
const read = (address: string, remembered: { display?: string; unit?: string } | null = null, phone = false) =>
	readCalendarState(new URLSearchParams(address), { displays: ['calendar', 'team', 'list'], remembered, phone });

describe('calendar views', () => {
	it('offers the views and the kinds of the modules a workspace has', () => {
		expect(calendarAccess(session(['calendar.read'], ['calendar', 'physio']))).toEqual({
			displays: ['calendar', 'team', 'list', 'board'],
			types: ['appointments'],
			boards: ['appointments'],
			kinds: ['meeting', 'physio', 'other'],
			ownVisits: false,
			ownOnly: false,
		});
		// The planner adds the tasks and their board.
		expect(calendarAccess(session(['calendar.read', 'planner.read'], ['calendar', 'planner']))).toMatchObject({
			displays: ['calendar', 'team', 'list', 'board'],
			types: ['appointments', 'tasks'],
			boards: ['appointments', 'tasks'],
		});
		expect(calendarAccess(session(['planner.read'], ['calendar']))).toMatchObject({ displays: [], types: [] });
		expect(calendarAccess(session([], ['calendar', 'physio'])).displays).toEqual([]);
		// Care staff without the calendar get their own released visits: the list first, the grid by day or week.
		expect(calendarAccess(session(['spitex.own.read'], ['calendar', 'spitex']))).toMatchObject({
			displays: ['calendar', 'list'],
			boards: [],
			ownOnly: true,
		});
		const care = (address: string) =>
			readCalendarState(new URLSearchParams(address), {
				displays: ['calendar', 'list'],
				phone: true,
				ownOnly: true,
			});
		expect(care('')).toMatchObject({ display: 'list', unit: 'week', mine: true });
		expect(care('view=calendar&unit=month')).toMatchObject({ display: 'calendar', unit: 'day' });
		expect(unitsOf('calendar', true)).toEqual(['day', 'week']);
		expect(unitsOf('list', true)).toEqual(['day', 'week', 'month']);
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
		expect(read('view=list', null, true)).toMatchObject({ display: 'list', unit: 'week' });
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
		expect(calendarQuery(state)).toEqual({ view: 'calendar', unit: 'day', mine: '1', hide: 'physio', types: null });
		expect(calendarQuery(read('view=team'))).toEqual({
			view: 'team',
			unit: 'day',
			mine: null,
			hide: null,
			types: null,
		});
	});

	it('shows appointments and tasks unless the address narrows them, and boards one type', () => {
		const types = ['appointments', 'tasks'] as const;
		const options = { displays: ['calendar', 'list', 'board'] as const, types, phone: false };
		const all = readCalendarState(new URLSearchParams('view=list'), options);
		expect(all.types).toEqual(['appointments', 'tasks']);
		expect(calendarQuery(all, types).types).toBeNull();
		const board = readCalendarState(new URLSearchParams('view=board&types=tasks,nonsense'), options);
		expect(board).toMatchObject({ display: 'board', types: ['tasks'] });
		expect(calendarQuery(board, types).types).toBe('tasks');
		// Someone without the planner never gets tasks from the address.
		const calendar = readCalendarState(new URLSearchParams('types=tasks'), { ...options, types: ['appointments'] });
		expect(calendar.types).toEqual(['appointments']);
		expect(boardType(board, ['tasks'])).toBe('tasks');
		expect(boardType(all, ['tasks'])).toBe('tasks');
		expect(boardType(all, ['appointments', 'tasks'])).toBe('appointments');
	});
});
