import { orderAt, spacedOrders } from '../shared/ordering.ts';
import type { Task } from './tasks.ts';
import { canMoveReportTask } from './report-tasks.ts';

export type TaskPosition = Pick<Task, 'status' | 'order'>;
type Positioned = TaskPosition & Pick<Task, 'id' | 'reportVisitId'>;

export interface TaskPlacement<Row extends Positioned = Task> {
	row: Row;
	position: TaskPosition;
}

export function taskColumn<Row extends Positioned>(tasks: readonly Row[], status: Task['status']) {
	return tasks.filter((task) => task.status === status).toSorted((a, b) => a.order - b.order);
}

/** Map a filtered board position to its neighbours in the complete column. Keep hidden rows in order.
 * Re-space the column only if the gap is exhausted or the new key would overflow the signed storage field. */
export function placeTask<Row extends Positioned>(
	tasks: readonly Row[],
	visible: readonly Row[],
	task: Row,
	status: Task['status'],
	index: number,
): TaskPlacement<Row>[] {
	if (task.reportVisitId && !canMoveReportTask(task.status, status, ['status', 'order'])) return [];
	const others = taskColumn(tasks, status).filter((row) => row.id !== task.id);
	const shown = visible.filter((row) => row.id !== task.id);
	const anchor = shown[index] ?? shown.at(-1);
	const at = anchor ? others.findIndex((row) => row.id === anchor.id) + (shown[index] ? 0 : 1) : others.length;
	const key = orderAt(
		others.map((row) => row.order),
		at,
	);
	if (key !== null && key >= -2147483648 && key <= 2147483647) {
		return task.status === status && task.order === key ? [] : [{ row: task, position: { status, order: key } }];
	}
	others.splice(at, 0, task);
	const orders = spacedOrders(others.length);
	return others.flatMap((row, i) => {
		const order = orders[i];
		return row.status === status && row.order === order ? [] : [{ row, position: { status, order } }];
	});
}
