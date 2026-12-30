import { startOfWeek } from '@clinks/domain/dates';
import { type WorkWeek } from '@clinks/domain/work-time';
import type { Repository } from '@clinks/contracts/repository';
import type { ClockActions } from './clock-actions.ts';
import { type TimeState } from './time-data.ts';

export class WeekActions {
	constructor(
		private readonly state: Pick<TimeState, 'me' | 'selected' | 'running' | 'nowIso' | 'team' | 'weekOf' | 'tenantId'>,
		private readonly store: Pick<Repository<WorkWeek>, 'create' | 'update' | 'remove'>,
		private readonly clock: Pick<ClockActions, 'clockOut'>,
	) {}
	async submitWeek() {
		const { me, selected, tenantId, running } = this.state;
		if (!me || !tenantId || this.state.weekOf(selected)) return;
		const weekStart = startOfWeek(selected);
		if (running && startOfWeek(running.date) === weekStart) await this.clock.clockOut();
		if (me !== this.state.me || tenantId !== this.state.tenantId) return;
		await this.store.create({
			userId: me,
			weekStart,
			status: 'submitted',
			decidedBy: null,
			decidedAt: null,
		});
	}

	async withdrawWeek() {
		const week = this.state.weekOf(this.state.selected);
		if (week?.status === 'submitted') await this.store.remove(week.id);
	}

	approve(week: WorkWeek) {
		return this.store.update(week.id, week.revision, {
			status: 'approved',
			// The API records who decided; the demo keeps what is sent.
			decidedBy: this.state.me ?? null,
			decidedAt: this.state.nowIso,
		});
	}

	async approveAll() {
		const { me, tenantId, team } = this.state;
		for (const { week } of team) {
			if (me !== this.state.me || tenantId !== this.state.tenantId) return;
			if (week?.status === 'submitted') await this.approve(week);
		}
	}

	handBack(week: WorkWeek) {
		return this.store.remove(week.id);
	}
}
