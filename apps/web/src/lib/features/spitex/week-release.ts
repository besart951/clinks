import type { WeekRelease } from '@clinks/domain/care';
import { isoWeek } from '@clinks/domain/dates';
import { sessionScope, type ScopedSource } from '../../data/session-scope.ts';
import type { Workspace } from '../../workspace-context.ts';
import type { PlanningData } from './planning-data.ts';

type Source = ScopedSource &
	Pick<Workspace, 'run'> & {
		readonly session: Pick<Workspace['session'], 'can' | 'hasModule'>;
		readonly api: { weekReleases: Pick<Workspace['api']['weekReleases'], 'create' | 'remove'> };
	};

type Week = Pick<PlanningData, 'weekStart' | 'release'>;

/** Confirmation belongs to the week and the particular release the dispatcher saw. */
export function weekReleaseActions(workspace: Source, current: () => Week | null) {
	const scope = sessionScope(workspace);
	const repository = workspace.api.weekReleases;
	let pending = false;
	return (release: WeekRelease | null) => {
		const weekStart = current()?.weekStart;
		return async () => {
			const week = current();
			if (!weekStart || week?.weekStart !== weekStart || week.release?.id !== release?.id) return;
			if (
				pending ||
				!scope.active() ||
				!workspace.session.hasModule('spitex') ||
				!workspace.session.can('spitex.release')
			)
				return;
			pending = true;
			try {
				const successParams = { week: isoWeek(weekStart) };
				if (release) {
					await workspace.run(() => repository.remove(release.id), {
						success: 'ui.ws.spitex.release.withdrawn',
						successParams,
					});
				} else {
					await workspace.run(() => repository.create({ weekStart, releasedBy: scope.userId }), {
						success: 'ui.ws.spitex.release.released',
						successParams,
					});
				}
			} finally {
				pending = false;
			}
		};
	};
}
