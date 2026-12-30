import type { TaskId } from '@clinks/domain/ids';
import { orderGap } from '@clinks/domain/ordering';
import type { CalendarDate } from '@clinks/domain/records';
import { placeTask, taskColumn } from '@clinks/domain/task-placement';
import { taskStatuses, type Task, type TaskPriority, type TaskStatus } from '@clinks/domain/tasks';
import type { PartyReader } from '../../data/parties/directory.ts';
import { loadPartyViews, partyTableNames, type PartyView } from '../../data/parties/directory.ts';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';
import { TaskMoves } from './task-moves.ts';

export type PlannerContext = PartyReader &
	Pick<Workspace, 'changes' | 'run' | 't'> & {
		readonly api: { tasks: Pick<Workspace['api']['tasks'], 'create' | 'get' | 'list' | 'update'> };
		readonly session: Pick<Workspace['session'], 'tenantId' | 'user' | 'scopeVersion'>;
	};

export interface PlannerData {
	tasks: Task[];
	contacts: PartyView[];
}

/**
 * The tasks in the calendar: the board's filters, columns and drag & drop between and within columns, and the tasks
 * due on a day for the grid and the list. «Nur meine» is the calendar's.
 */
export class PlannerModel {
	readonly resource: Resource<PlannerData>;
	onCreated?: (task: Task) => void;
	search = $state('');
	priority = $state<TaskPriority | ''>('');
	label = $state('');
	readonly #mine: () => boolean;
	readonly #workspace: PlannerContext;
	readonly #moves: TaskMoves;

	constructor(workspace: PlannerContext, mine: () => boolean = () => false) {
		this.#workspace = workspace;
		this.#mine = mine;
		this.resource = new Resource(workspace.changes, [...partyTableNames, 'tasks'], async () => {
			const [tasks, contacts] = await Promise.all([
				workspace.api.tasks.list(),
				workspace.session.can('contacts.read') ? loadPartyViews(workspace) : Promise.resolve([]),
			]);
			return { tasks: tasks.map(this.#moves.preview), contacts };
		});
		this.#moves = new TaskMoves(workspace, {
			patch: (change) => this.resource.patch((data) => ({ ...data, tasks: data.tasks.map(change) })),
			reload: () => void this.resource.reload(true),
		});
	}

	/** The local save can finish before the subscription refreshes, or after a workspace switch. */
	created(task: Task) {
		if (task.tenantId !== this.#workspace.session.tenantId) return;
		this.resource.patch((data) =>
			data.tasks.some((row) => row.id === task.id) ? data : { ...data, tasks: [...data.tasks, task] },
		);
		this.onCreated?.(task);
	}

	get onlyMine(): boolean {
		return this.#mine();
	}

	get labels(): string[] {
		return [...new Set((this.resource.data?.tasks ?? []).flatMap((task) => task.labels))].sort();
	}

	get filtered(): Task[] {
		const me = this.#workspace.session.user?.id;
		const query = this.search.trim().toLowerCase();
		return (this.resource.data?.tasks ?? []).filter(
			(task) =>
				(!this.onlyMine || (me !== undefined && task.assigneeIds.includes(me))) &&
				(!this.priority || task.priority === this.priority) &&
				(!this.label || task.labels.includes(this.label)) &&
				(!query || `${task.title} ${task.description}`.toLowerCase().includes(query)),
		);
	}

	/** The tasks due on a day, open ones first. */
	due(date: CalendarDate): Task[] {
		return this.filtered
			.filter((task) => task.dueDate === date)
			.sort((left, right) => Number(left.status === 'done') - Number(right.status === 'done'));
	}

	column(status: TaskStatus): Task[] {
		return taskColumn(this.filtered, status);
	}

	get columns() {
		return taskStatuses.map((status) => ({ status, tasks: this.column(status) }));
	}

	find(id: TaskId | string | null): Task | null {
		return this.resource.data?.tasks.find((task) => task.id === id) ?? null;
	}

	moveTo(task: Task, status: TaskStatus, index: number) {
		const changes = placeTask(this.resource.data?.tasks ?? [], this.column(status), task, status, index);
		return this.#moves.move(task, changes);
	}

	async quickAdd(title: string, status: TaskStatus) {
		if (!title.trim()) return;
		const me = this.#workspace.session.user?.id;
		await this.#workspace.run(() =>
			this.#workspace.api.tasks.create({
				title: title.trim(),
				description: '',
				status,
				priority: 'medium',
				assigneeIds: me ? [me] : [],
				dueDate: null,
				labels: [],
				order: this.#endOrder(status),
				partyId: null,
				checklist: [],
			}),
		);
	}

	#endOrder(status: TaskStatus) {
		const orders = (this.resource.data?.tasks ?? []).filter((row) => row.status === status).map((row) => row.order);
		return orders.length > 0 ? Math.max(...orders) + orderGap : 0;
	}

	async toggleDone(task: Task) {
		if (task.reportVisitId && task.status === 'done') return;
		const status: TaskStatus = task.status === 'done' ? 'todo' : 'done';
		await this.#workspace.run(() => this.#workspace.api.tasks.update(task.id, task.revision, { status }), {
			success: status === 'done' ? 'ui.ws.planner.completed' : 'ui.ws.planner.reopened',
			successParams: { title: task.title },
		});
	}
}
