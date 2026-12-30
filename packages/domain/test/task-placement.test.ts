import { expect, it } from 'vitest';
import { placeTask, taskColumn } from '../src/planner/task-placement.ts';
import type { TaskId, AppointmentId } from '../src/shared/ids.ts';
import type { TaskStatus } from '../src/planner/tasks.ts';

function task(id: string, order: number, status: TaskStatus = 'todo') {
	return { id: id as TaskId, status, order };
}
const moved = task('drag', 100, 'review');
const start = task('early', 0),
	hidden = task('filtered', 1024),
	end = task('late', 2048);
const tasks = [end, hidden, moved, start];

it('keeps hidden neighbours in order when crossing columns with a filter', () => {
	expect(placeTask(tasks, [{ ...start }, { ...end }], moved, 'todo', 1)).toEqual([
		{ row: moved, position: { status: 'todo', order: 1536 } },
	]);
	expect(placeTask(tasks, [start], moved, 'todo', 1)[0].position.order).toBe(512);
	expect(placeTask(tasks, [], moved, 'todo', 0)[0].position.order).toBe(3072);
	expect(taskColumn(tasks, 'todo')).toEqual([start, hidden, end]);
	expect(tasks[0]).toBe(end);
});

it('reorders against the remaining visible rows, leaving a completed report in its final status', () => {
	expect(placeTask(tasks, [start, hidden, end], end, 'todo', 0)[0].position.order).toBe(-1024);
	const report = { ...task('report', 100, 'done'), reportVisitId: 'visit' as AppointmentId };
	expect(placeTask([...tasks, report], [start], report, 'todo', 0)).toEqual([]);
});

it('re-spaces tight keys and keys at either storage limit, leaving unchanged neighbours alone', () => {
	const near = task('second', 1);
	expect(placeTask([start, near], [start, near], moved, 'todo', 1)).toEqual([
		{ row: moved, position: { status: 'todo', order: 1024 } },
		{ row: near, position: { status: 'todo', order: 2048 } },
	]);
	for (const boundary of [-2147483648, 2147483647]) {
		const row = task('limit', boundary);
		const placements = placeTask([row], [row], moved, 'todo', boundary < 0 ? 0 : 1);
		expect(placements.map((change) => change.position.order)).toEqual([0, 1024]);
		expect(placements[0].row).toBe(boundary < 0 ? moved : row);
	}
});
