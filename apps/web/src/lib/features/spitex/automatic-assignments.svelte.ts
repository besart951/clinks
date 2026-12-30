import { plannedPlacements, type TourDay } from '@clinks/domain/tour-slots';
import type { Appointment } from '@clinks/domain/appointments';
import type { UserId } from '@clinks/domain/ids';
import { sessionScope, type ScopedSource } from '../../data/session-scope.ts';
import type { TourRepository } from '../../data/spitex/capacity.ts';
import type { Workspace } from '../../workspace-context.ts';
import { canPlan } from './plan-access.ts';

export type AssignmentSource = ScopedSource &
	Pick<Workspace, 't' | 'message'> & {
		readonly session: Pick<Workspace['session'], 'can' | 'hasModule'>;
		readonly capacity: Pick<TourRepository, 'place'>;
		readonly notify: Pick<Workspace['notify'], 'error' | 'info' | 'success'>;
	};

export class AutomaticAssignments {
	busy = $state(false);
	readonly #active: () => boolean;
	constructor(
		private readonly source: AssignmentSource,
		private readonly reload: () => Promise<void>,
	) {
		const scope = sessionScope(source);
		this.#active = () => scope.active() && canPlan(source.session);
	}

	async submit(
		open: readonly Appointment[],
		day: readonly Appointment[],
		staff: readonly UserId[],
		slots: TourDay | null,
	) {
		if (this.busy || !this.#active()) return;
		const { t, notify, capacity, message } = this.source;
		if (!slots) {
			notify.error(t('ui.ws.tour.unavailable'));
			return;
		}
		const plan = plannedPlacements(open, day, staff, slots);
		if (!plan.length) {
			notify.info(t('ui.ws.spitex.nothing_to_assign'));
			return;
		}
		this.busy = true;
		try {
			for (const expected of plan) {
				if (!this.#active()) return;
				await capacity.place({ date: slots.date, target: expected.minutes, expected });
			}
			if (this.#active())
				notify.success(t('ui.ws.spitex.auto_assigned', { count: plan.length, open: open.length - plan.length }));
		} catch (error) {
			if (this.#active()) notify.error(message(error));
		} finally {
			try {
				if (this.#active()) await this.reload();
			} finally {
				this.busy = false;
			}
		}
	}
}
