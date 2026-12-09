import { describe, expect, it } from 'vitest';
import type { UserId } from '@clinks/domain/ids';
import { changeFor, columnOf, columnsFor } from '../src/lib/features/calendar/appointment-board.ts';

const me = 'u-me' as UserId;
const other = 'u-other' as UserId;
const spitex = { open: true, cancelled: false };
const physio = { open: false, cancelled: false };
const visit = (status: 'planned' | 'confirmed' | 'done' | 'cancelled', assigneeId: UserId | null) => ({
	status,
	assigneeId,
	kind: 'spitex' as const,
});

describe('appointment board', () => {
	it('shows «Offen» only in Spitex and «Abgesagt» only when asked for', () => {
		expect(columnsFor(physio)).toEqual(['planned', 'confirmed', 'done']);
		expect(columnsFor({ open: true, cancelled: true })).toEqual(['open', 'planned', 'confirmed', 'done', 'cancelled']);
	});

	it('puts an appointment in the column of its status, an unassigned visit in «Offen»', () => {
		expect(columnOf(visit('planned', null), spitex)).toBe('open');
		expect(columnOf(visit('confirmed', null), spitex)).toBe('open');
		expect(columnOf(visit('done', null), spitex)).toBe('done');
		expect(columnOf(visit('cancelled', null), spitex)).toBe('cancelled');
		expect(columnOf(visit('confirmed', other), spitex)).toBe('confirmed');
		expect(columnOf({ ...visit('planned', null), kind: 'physio' }, physio)).toBe('planned');
	});

	it('sets the status on a drop, gives a visit back in «Offen» and takes it out of there', () => {
		const options = { ...spitex, me };
		expect(changeFor(visit('planned', other), 'confirmed', options)).toEqual({ status: 'confirmed' });
		expect(changeFor(visit('confirmed', other), 'open', options)).toEqual({ assigneeId: null, status: 'planned' });
		expect(changeFor(visit('planned', null), 'planned', options)).toEqual({ assigneeId: me });
		expect(changeFor(visit('planned', null), 'done', options)).toEqual({ status: 'done', assigneeId: me });
		expect(changeFor(visit('planned', null), 'cancelled', options)).toEqual({ status: 'cancelled' });
		expect(changeFor(visit('done', other), 'done', options)).toBeNull();
		expect(changeFor(visit('planned', null), 'open', options)).toBeNull();
	});
});
