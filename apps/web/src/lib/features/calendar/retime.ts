import type { Appointment } from '@clinks/domain/appointments';
import type { AppointmentId } from '@clinks/domain/ids';
import type { Timestamp } from '@clinks/domain/records';
import type { Workspace } from '../../workspace.svelte.ts';

export interface AppointmentTimes {
	start: Timestamp;
	end: Timestamp;
}

/**
 * Saves a new start and end for an appointment (after resizing it on the grid) with an undo toast.
 * The caller has already shown the new times; it reloads when this returns null. `label` names the appointment
 * in the toast («Anna Meier · Morgenpflege»).
 */
export function saveTimes(workspace: Workspace, appointment: Appointment, times: AppointmentTimes, label: string) {
	const api = workspace.api.appointments;
	return workspace.run(() => api.update(appointment.id, appointment.revision, times), {
		success: 'ui.ws.calendar.retimed',
		successParams: { title: label },
		undo: async () => {
			const current = await api.get(appointment.id);
			return api.update(current.id, current.revision, { start: appointment.start, end: appointment.end });
		},
	});
}

interface TimeEditor {
	save: (row: Appointment, times: AppointmentTimes) => Promise<Appointment | null>;
	patch: (update: (row: Appointment) => Appointment) => void;
	reload: () => void;
}

/**
 * A drag and the next arrow key can both land before the grid reloads. Chain edits of the same
 * entry to our own confirmed revision. A concurrent edit by somebody else still raises a conflict.
 */
export class TimeEdits {
	readonly #pending = new Map<AppointmentId, { times: AppointmentTimes; saved: Promise<Appointment | null> }>();
	readonly #editor: TimeEditor;

	constructor(editor: TimeEditor) {
		this.#editor = editor;
	}

	/** An intermediate reload must not undo the latest keystroke. */
	display = (row: Appointment): Appointment => {
		const pending = this.#pending.get(row.id);
		return pending ? { ...row, ...pending.times } : row;
	};

	async resize(row: Appointment, times: AppointmentTimes) {
		if (times.start === row.start && times.end === row.end) return;
		const previous = this.#pending.get(row.id);
		const saved = previous
			? previous.saved.then((confirmed) => confirmed && this.#editor.save(confirmed, times))
			: this.#editor.save(row, times);
		this.#pending.set(row.id, { times, saved });
		this.#editor.patch(this.display);

		const confirmed = await saved;
		if (this.#pending.get(row.id)?.saved !== saved) return;
		this.#pending.delete(row.id);
		if (!confirmed) {
			this.#editor.reload();
			return;
		}
		this.#editor.patch((item) => (item.id === row.id && item.revision <= confirmed.revision ? confirmed : item));
	}
}
