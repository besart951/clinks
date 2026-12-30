import type { Patchable } from '@clinks/contracts/repository';
import type { TaskId } from '@clinks/domain/ids';
import type { Task } from '@clinks/domain/tasks';
import type { TaskPlacement, TaskPosition } from '@clinks/domain/task-placement';
import { ApiError } from '../../data/api-error.ts';
import { sessionScope, type ScopedSource } from '../../data/session-scope.ts';
import type { WorkspaceActions } from '../../state/actions.ts';

type MovementSource = ScopedSource &
	Pick<WorkspaceActions, 'run'> & {
		readonly api: { tasks: Patchable<Task, TaskPosition> };
	};

interface Display {
	patch(update: (task: Task) => Task): void;
	reload(): void;
}

interface Waiting {
	pending: Pending;
	position: TaskPosition;
}

interface Pending {
	confirmed: Task;
	preview: TaskPosition;
	writes: number;
	failed: boolean;
}

/** A move can re-number neighbouring tasks, so writes across the board share a queue.
 * Only a successful local write can advance the revision used by the next gesture. */
export class TaskMoves {
	readonly #source: MovementSource;
	readonly #display: Display;
	readonly #scope: ReturnType<typeof sessionScope>;
	readonly #pending = new Map<TaskId, Pending>();
	#tail = Promise.resolve();

	constructor(source: MovementSource, display: Display) {
		this.#source = source;
		this.#display = display;
		this.#scope = sessionScope(source);
	}

	preview = (row: Task): Task => {
		const waiting = this.#pending.get(row.id);
		if (!waiting || row.revision > waiting.confirmed.revision) return row;
		return { ...waiting.confirmed, ...waiting.preview };
	};

	move(task: Task, changes: readonly TaskPlacement[]) {
		const change = changes.find((change) => change.row.id === task.id);
		if (!change) return;
		const { status } = change.position;
		const moved = status !== task.status;
		return this.#source.run(() => this.#save(changes), {
			success: moved ? 'ui.ws.planner.moved_to' : undefined,
			successParams: { column: this.#source.t(`ui.ws.task.status.${status}`) },
			undo: moved && !(task.reportVisitId && status === 'done') ? () => this.#undo(change) : undefined,
		});
	}

	async #undo({ row, position }: TaskPlacement) {
		this.#scope.check();
		const current = await this.#source.api.tasks.get(row.id);
		this.#scope.check();
		if (this.#pending.has(row.id) || current.status !== position.status || current.order !== position.order)
			throw this.#conflict();
		await this.#save([{ row: current, position: { status: row.status, order: row.order } }]);
	}

	#conflict() {
		return new ApiError('conflict', this.#source.t('error.conflict'));
	}

	#queue({ row, position }: TaskPlacement): Waiting {
		const pending = this.#pending.get(row.id) ?? { confirmed: row, preview: position, writes: 0, failed: false };
		pending.preview = position;
		pending.writes++;
		this.#pending.set(row.id, pending);
		return { pending, position };
	}

	async #commit(waiting: readonly Waiting[]) {
		for (const { pending, position } of waiting) {
			this.#scope.check();
			if (pending.failed) throw this.#conflict();
			const { id, revision } = pending.confirmed;
			pending.confirmed = await this.#source.api.tasks.update(id, revision, position);
		}
		this.#scope.check();
	}

	#settle(waiting: readonly Waiting[], failed: boolean) {
		const settled = new Map<TaskId, Task>();
		for (const { pending } of waiting) {
			if (failed) pending.failed = true;
			if (--pending.writes) continue;
			const task = pending.confirmed;
			this.#pending.delete(task.id);
			settled.set(task.id, task);
		}
		if (!this.#scope.active()) return;
		this.#display.patch((row) => {
			const saved = settled.get(row.id);
			return saved && row.revision <= saved.revision ? saved : row;
		});
		if (failed) this.#display.reload();
	}

	#save(changes: readonly TaskPlacement[]) {
		this.#scope.check();
		if (changes.some(({ row }) => row.tenantId !== this.#scope.tenantId)) throw this.#conflict();
		const waiting = changes.map((change) => this.#queue(change));
		this.#display.patch(this.preview);
		const write = this.#tail.then(() => this.#commit(waiting));
		// Settle before the next write. A failed edit blocks its dependents, not unrelated cards.
		this.#tail = write.then(
			() => this.#settle(waiting, false),
			() => this.#settle(waiting, true),
		);
		return write;
	}
}
