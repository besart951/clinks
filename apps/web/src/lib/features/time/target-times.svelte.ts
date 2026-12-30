import type { UserId } from '@clinks/domain/ids';
import type { CalendarDate } from '@clinks/domain/records';
import { today } from '@clinks/domain/dates';
import { fieldAccess, type FieldAccess, type FieldModeOptions } from '@clinks/domain/field-mode';
import { weeklyTargetOn, type TargetTimeEntry } from '@clinks/domain/work-time';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';

type TargetTimesContext = Pick<Workspace, 'changes' | 'patch' | 'run' | 't'> & {
	readonly api: Pick<Workspace['api'], 'targetTimes'>;
	readonly session: Pick<Workspace['session'], 'can' | 'user'>;
};

/** A person's target time on one day: whose it is, the weekly minutes in force then and all their entries. */
export interface TargetTime {
	userId: UserId;
	name: string;
	minutes: number;
	/** The day `minutes` is read for. */
	on: CalendarDate;
	/** Every entry of the person, the latest first. */
	history: TargetTimeEntry[];
}

/**
 * Target times (Sollzeit, Pensum) of the team, each valid from a date: a change counts from its day on, the days
 * before keep the target in force then. Who manages the team changes them where they are shown; everyone else sees
 * their own as text and others' only where the plan needs them. The API checks `team.manage` again on every write.
 */
export class TargetTimes {
	#workspace: TargetTimesContext;
	readonly resource: Resource<TargetTimeEntry[]>;

	constructor(workspace: TargetTimesContext) {
		this.#workspace = workspace;
		this.resource = new Resource(workspace.changes, ['targetTimes'], () =>
			workspace.api.targetTimes.list().catch(() => []),
		);
	}

	/** The person's target in force on `on` (today by default). */
	of(person: { id: UserId; name: string }, on: CalendarDate = today()): TargetTime {
		const history = (this.resource.data ?? [])
			.filter((entry) => entry.userId === person.id)
			.sort((a, b) => b.validFrom.localeCompare(a.validFrom));
		return { userId: person.id, name: person.name, minutes: weeklyTargetOn(history, on), on, history };
	}

	/**
	 * How a target time appears: editable with `team.manage`, never for the person themselves. `view` says who else
	 * sees it (the plan shows everyone's, the time tracking only one's own).
	 */
	access(target: TargetTime, view: FieldModeOptions['view'] = 'own'): FieldAccess {
		return fieldAccess(this.#workspace.session, 'team.manage', {
			own: target.userId === this.#workspace.session.user?.id,
			view,
			selfProtected: true,
		});
	}

	/** Sets the weekly minutes from `validFrom` on; an entry for that very day is changed instead of doubled. */
	save(target: TargetTime, minutes: number, validFrom: CalendarDate) {
		const api = this.#workspace.api.targetTimes;
		const label = this.#workspace.t('ui.ws.target.saved_label', { name: target.name });
		const same = target.history.find((entry) => entry.validFrom === validFrom);
		if (same) return this.#workspace.patch(api, same, { weeklyTargetMinutes: minutes }, label);
		let created: TargetTimeEntry | null = null;
		return this.#workspace.run(
			async () => (created = await api.create({ userId: target.userId, validFrom, weeklyTargetMinutes: minutes })),
			{
				success: 'ui.ws.inline.saved',
				successParams: { field: label },
				undo: async () => {
					if (created) await api.remove(created.id);
				},
			},
		);
	}
}
