import { today, toCalendarDate } from '@clinks/domain/dates';
import type { Appointment } from '@clinks/domain/appointments';
import type { TimeEntry } from '@clinks/domain/care';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';

type TimeEntriesContext = Pick<Workspace, 'changes' | 'run'> & {
	readonly api: Pick<Workspace['api'], 'appointments' | 'timeEntries'>;
	readonly session: Pick<Workspace['session'], 'user'>;
};

/** Weekly time tracking per person, compared with the planned visit time. */
export class TimeTrackingModel {
	readonly resource: Resource<{ entries: TimeEntry[]; visits: Appointment[] }>;
	date = $state(today());
	minutes = $state(480);
	description = $state('');
	#workspace: TimeEntriesContext;

	constructor(workspace: TimeEntriesContext) {
		this.#workspace = workspace;
		this.resource = new Resource(workspace.changes, ['timeEntries', 'appointments'], async () => {
			const since = new Date(Date.now() - 21 * 86_400_000).toISOString();
			const [entries, visits] = await Promise.all([
				workspace.api.timeEntries.list(),
				workspace.api.appointments.list(
					(row) => row.kind === 'spitex' && row.start >= since && row.status !== 'cancelled',
				),
			]);
			return { entries: entries.sort((left, right) => right.date.localeCompare(left.date)), visits };
		});
	}

	plannedMinutes(userId: string, date: string) {
		return (this.resource.data?.visits ?? [])
			.filter((visit) => visit.assigneeId === userId && toCalendarDate(visit.start) === date)
			.reduce((sum, visit) => sum + (new Date(visit.end).getTime() - new Date(visit.start).getTime()) / 60_000, 0);
	}

	async add() {
		const userId = this.#workspace.session.user!.id;
		const result = await this.#workspace.run(
			() =>
				this.#workspace.api.timeEntries.create({
					userId,
					appointmentId: null,
					date: this.date,
					minutes: Number(this.minutes),
					description: this.description,
				}),
			{ success: 'ui.ws.spitex.time_saved' },
		);
		if (result) this.description = '';
	}

	async remove(entry: TimeEntry) {
		const api = this.#workspace.api.timeEntries;
		await this.#workspace.run(() => api.remove(entry.id), {
			success: 'ui.ws.spitex.time_deleted',
			undo: () => api.restore(entry),
		});
	}
}
