import type { Appointment } from '@clinks/domain/appointments';
import type { AppointmentId } from '@clinks/domain/ids';
import type { BoardChange } from './appointment-board.ts';

export type AppointmentTimes = Pick<Appointment, 'start' | 'end'>;
type Placement = AppointmentTimes & Pick<Appointment, 'assigneeId'>;
export type AppointmentEdit =
	| { kind: 'resize'; patch: AppointmentTimes }
	| { kind: 'move'; patch: Placement }
	| { kind: 'board'; patch: BoardChange; column: string }
	| { kind: 'assign'; patch: Placement; outside: boolean };

export const scheduleFields = ['start', 'end', 'assigneeId', 'status'] as const;
export type SchedulePatch = Partial<Pick<Appointment, (typeof scheduleFields)[number]>>;

export function changedFields(row: Appointment, patch: SchedulePatch) {
	return scheduleFields.filter((field) => patch[field] !== undefined && row[field] !== patch[field]);
}

interface Editor {
	save(row: Appointment, edit: AppointmentEdit): Promise<Appointment | null>;
	patch(update: (row: Appointment) => Appointment): void;
	reload(): void;
}

interface Pending {
	confirmed: Appointment;
	changes: SchedulePatch;
	last: Promise<Appointment | null> | null;
}

/** Serialize edits of the same appointment across the grid, board and dispatch views.
 * Only our own successful writes may advance the revision used by the next command.
 */
export class AppointmentEdits {
	readonly #pending = new Map<AppointmentId, Pending>();
	readonly #editor: Editor;
	constructor(editor: Editor) {
		this.#editor = editor;
	}

	/** Keep optimistic changes during partial refreshes. A newer remote revision must stay visible. */
	display = (row: Appointment): Appointment => {
		const pending = this.#pending.get(row.id);
		if (!pending || row.revision > pending.confirmed.revision) return row;
		return { ...pending.confirmed, ...pending.changes };
	};

	resize(row: Appointment, times: AppointmentTimes) {
		return this.submit(row, { kind: 'resize', patch: times });
	}

	async submit(row: Appointment, edit: AppointmentEdit) {
		const visible = this.display(row);
		const patch: SchedulePatch = edit.patch;
		if (!changedFields(visible, patch).length) return;
		const entry: Pending = this.#pending.get(row.id) ?? { confirmed: row, changes: {}, last: null };
		const commit = async () => {
			const saved = await this.#editor.save(entry.confirmed, edit);
			if (saved) entry.confirmed = saved;
			return saved;
		};
		const result = entry.last ? entry.last.then((saved) => saved && commit()) : commit();
		entry.last = result;
		entry.changes = { ...entry.changes, ...patch };
		this.#pending.set(row.id, entry);
		this.#editor.patch(this.display);
		let saved: Appointment | null = null;
		try {
			saved = await result;
		} finally {
			if (entry.last === result) {
				this.#pending.delete(row.id);
				// A network failure can prevent reloading as well. Restore the last confirmed row immediately.
				this.#editor.patch((current) =>
					current.id === row.id && current.revision <= entry.confirmed.revision ? entry.confirmed : current,
				);
				if (!saved) this.#editor.reload();
			}
		}
	}
}
