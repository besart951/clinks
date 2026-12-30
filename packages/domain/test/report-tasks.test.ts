import { expect, it } from 'vitest';
import { canMoveReportTask, reportTaskChange } from '../src/planner/report-tasks.ts';
const open = { reportRecipientId: 'first', status: 'todo', dueDate: '2027-01-03' };
const target = { recipient: 'first', dueDate: '2027-01-03', title: 'Private' };
const closed = { ...open, status: 'done' };

it('limits the recipient to movement and never reopens a completed task', () => {
	expect(canMoveReportTask('todo', 'done', ['order', 'status'])).toBe(true);
	expect(canMoveReportTask('done', 'done', ['order'])).toBe(true);
	expect(canMoveReportTask('done', 'todo', ['status'])).toBe(false);
	for (const key of ['title', 'priority', 'dueDate', 'reportVisitId', 'assigneeIds', 'description', 'futureField'])
		expect(canMoveReportTask('todo', 'done', ['status', key])).toBe(false);
});
it('creates one reminder and tracks recipient and due date changes without resetting unchanged progress', () => {
	expect(reportTaskChange(undefined, null)).toBeNull();
	expect(reportTaskChange(undefined, target)).toEqual({ kind: 'created', reminder: target });
	expect(reportTaskChange({ ...open, status: 'in_progress' }, target)).toBeNull();
	for (const reminder of [
		{ ...target, recipient: 'next' },
		{ ...target, dueDate: '2027-01-04' },
	])
		expect(reportTaskChange(open, reminder)).toEqual({ kind: 'reassigned', task: open, reminder });
});
it('distinguishes manual completion from an automatic closure and reuses the same identity', () => {
	expect(reportTaskChange(open, null)).toEqual({ kind: 'completed', task: open, reminder: null });
	expect(reportTaskChange(closed, { ...target, recipient: 'other' })).toBeNull();
	const automatic = { ...closed, reportRecipientId: null, id: 'same' };
	expect(reportTaskChange(automatic, null)).toBeNull();
	expect(reportTaskChange(automatic, target)).toEqual({ kind: 'reassigned', task: automatic, reminder: target });
});
