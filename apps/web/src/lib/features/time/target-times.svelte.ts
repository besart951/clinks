import type { UserId } from '@clinks/domain/ids';
import type { EmployeeFacet } from '@clinks/domain/party-facets';
import { fieldAccess, type FieldAccess, type FieldModeOptions } from '@clinks/domain/field-mode';
import { defaultWeeklyTargetMinutes } from '@clinks/domain/work-time';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';

/** A person's target time as one value: whose it is and the weekly minutes (full time when not set). */
export interface TargetTime {
	userId: UserId;
	name: string;
	minutes: number;
	/** The employment record that holds it; without one there is nothing to change here. */
	facet: EmployeeFacet | null;
}

/**
 * Target times (Sollzeit, Pensum) of the team, read from the people's employment records. Who manages the team
 * changes them where they are shown; everyone else sees their own as text and others' only where the plan needs
 * them. The API checks `team.manage` again on every write.
 */
export class TargetTimes {
	#workspace: Workspace;
	readonly resource: Resource<EmployeeFacet[]>;

	constructor(workspace: Workspace) {
		this.#workspace = workspace;
		this.resource = new Resource(workspace.db, ['employeeFacets'], () =>
			workspace.api.employeeFacets.list().catch(() => []),
		);
	}

	of(person: { id: UserId; name: string }): TargetTime {
		const facet = this.resource.data?.find((row) => row.userId === person.id) ?? null;
		return {
			userId: person.id,
			name: person.name,
			minutes: facet?.weeklyTargetMinutes ?? defaultWeeklyTargetMinutes,
			facet,
		};
	}

	/**
	 * How a target time appears: editable with `team.manage`, never for the person themselves, and only with an
	 * employment record to write to. `view` says who else sees it (the plan shows everyone's, the time tracking
	 * only one's own).
	 */
	access(target: TargetTime, view: FieldModeOptions['view'] = 'own'): FieldAccess {
		const access = fieldAccess(this.#workspace.session, 'team.manage', {
			own: target.userId === this.#workspace.session.user?.id,
			view,
			selfProtected: true,
		});
		return access.mode === 'edit' && !target.facet ? { mode: 'readonly', reason: 'right' } : access;
	}

	save(target: TargetTime, minutes: number) {
		if (!target.facet) return Promise.resolve(null);
		return this.#workspace.patch(
			this.#workspace.api.employeeFacets,
			target.facet,
			{ weeklyTargetMinutes: minutes },
			this.#workspace.t('ui.ws.target.saved_label', { name: target.name }),
		);
	}
}
