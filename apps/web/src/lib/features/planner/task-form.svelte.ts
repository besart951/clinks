import { saveTask } from './task-submission.ts';
import type { UserId } from '@clinks/domain/ids';
import type { Task } from '@clinks/domain/tasks';
import type { Draft } from '@clinks/contracts/repository';
import { FormSubmission } from '../../state/form-submission.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';

type TaskFormContext = Pick<Workspace, 'fieldErrors' | 'message' | 'run' | 'sync' | 't'> & {
	readonly network: Pick<Workspace['network'], 'offline'>;
	readonly notify: Pick<Workspace['notify'], 'error' | 'success' | 'warning'>;
	readonly api: Pick<Workspace['api'], 'notify'> & {
		tasks: Pick<Workspace['api']['tasks'], 'create' | 'update' | 'remove' | 'restore'>;
	};
	readonly session: Pick<Workspace['session'], 'tenantId' | 'user'>;
};

export const optionalTaskFields = [
	{ key: 'description', id: 't-description', label: 'ui.ws.planner.description' },
	{ key: 'checklist', id: 't-checklist', label: 'ui.ws.planner.checklist' },
	{ key: 'partyId', id: 't-contact', label: 'ui.ws.calendar.contact' },
	{ key: 'labels', id: 't-labels', label: 'ui.ws.planner.labels' },
] as const;

export type OptionalTaskField = (typeof optionalTaskFields)[number]['key'];

export function emptyTask(): Draft<Task> {
	return {
		title: '',
		description: '',
		status: 'todo',
		priority: 'medium',
		assigneeIds: [],
		dueDate: null,
		labels: [],
		order: 0,
		partyId: null,
		checklist: [],
	};
}

/** Creating or editing one task. Saving notifies newly assigned people. */
export class TaskFormModel {
	value = $state<Draft<Task>>(emptyTask());
	original = $state.raw<Task | null>(null);
	readonly #submission: FormSubmission;
	get busy() {
		return this.#submission.busy;
	}
	get fields() {
		return this.#submission.fields;
	}
	newItem = $state('');
	newLabel = $state('');
	#initial = $state('');
	#shown = $state<OptionalTaskField[]>([]);
	#workspace: TaskFormContext;

	dirty = $derived(JSON.stringify(this.value) !== this.#initial);

	constructor(workspace: TaskFormContext) {
		this.#workspace = workspace;
		this.#submission = new FormSubmission(workspace);
	}

	start(task: Task | null, preset: Partial<Draft<Task>> = {}) {
		this.original = task;
		const me = this.#workspace.session.user?.id;
		this.value = task
			? structuredClone($state.snapshot(task))
			: { ...emptyTask(), assigneeIds: me ? [me] : [], ...preset };
		this.#initial = JSON.stringify(this.value);
		this.#submission.clear();
		this.newItem = '';
		this.newLabel = '';
		this.#shown = optionalTaskFields.map(({ key }) => key).filter((key) => !!this.value[key]?.length);
	}

	optionalError(key: OptionalTaskField) {
		return this.fields[key] ?? Object.entries(this.fields).find(([path]) => path.startsWith(key + '.'))?.[1];
	}

	shows(key: OptionalTaskField) {
		return (
			this.original !== null || this.#shown.includes(key) || !!this.value[key]?.length || !!this.optionalError(key)
		);
	}

	reveal(key: OptionalTaskField) {
		this.#shown = [...this.#shown, key];
	}

	toggleAssignee(id: UserId) {
		this.value.assigneeIds = this.value.assigneeIds.includes(id)
			? this.value.assigneeIds.filter((candidate) => candidate !== id)
			: [...this.value.assigneeIds, id];
	}

	addChecklistItem() {
		if (!this.newItem.trim()) return;
		this.value.checklist = [...this.value.checklist, { text: this.newItem.trim(), done: false }];
		this.newItem = '';
	}

	removeChecklistItem(index: number) {
		this.value.checklist = this.value.checklist.filter((_, position) => position !== index);
	}

	addLabel() {
		const label = this.newLabel.trim();
		if (label && !this.value.labels.includes(label)) this.value.labels = [...this.value.labels, label];
		this.newLabel = '';
	}

	async save(): Promise<Task | null> {
		const { network, sync } = this.#workspace;
		const saved = await this.#submission.record(() =>
			saveTask(this.#workspace, this.original, $state.snapshot(this.value), !!sync && network.offline),
		);
		if (saved) {
			this.original = saved;
			this.value = structuredClone(saved);
			this.#initial = JSON.stringify(this.value);
		}
		return saved;
	}

	async remove(): Promise<boolean> {
		const original = this.original;
		if (!original) return false;
		const api = this.#workspace.api.tasks;
		return (
			(await this.#workspace.run(() => api.remove(original.id), {
				success: 'ui.ws.planner.deleted',
				undo: () => api.restore(original),
			})) !== null
		);
	}
}
